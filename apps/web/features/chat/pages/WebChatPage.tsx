'use client';

import {
  startTransition,
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
  useOptimistic,
  useRef,
  useSyncExternalStore,
} from 'react';
import { flushSync } from 'react-dom';
import { onDemand } from '@shared/components/OnDemand';
import { useHealthSpaceAvailable } from '@/features/health/hooks/use-health-space-available';
import { StudyModeIndicator } from '@/features/study/components/StudyModeIndicator';
import { isStudySessionActive } from '@/features/study/lib/study-session';
import { openGetHelp } from '@/features/support/lib/open-get-help';
import { useConversationStudySession } from '@/features/study/hooks/use-conversation-study-session';
import { retryableUserMessageId } from '@/features/chat/lib/retryable-turn';
import {
  adoptConversationUrl,
  conversationIdFromPath,
  openNewChatUrl,
} from '@/features/chat/lib/conversation-path';
import { useWindowEdgeOffset } from '@/features/chat/hooks/use-window-edge-offset';
import { useConnectIntentContinuation } from '@/features/chat/hooks/useConnectIntentContinuation';
import { useUsageWarningDismissals } from '@/features/chat/hooks/use-usage-warning-dismissals';
import { CHAT_OUTPUT_FORMAT_LABEL, type ChatOutputFormat } from '@/lib/chat-output-format';
import { isKeepableChatMessage } from '@/lib/chat-kept-messages';
import { clientProvisionalTitle, serverProvisionalTitle } from '@agiworkforce/cloud-contracts';
import { readPersistedRouteLane, readRouteLane } from '@agiworkforce/cloud-contracts';
import { putActiveLeafMessageId } from '@/features/chat/lib/activeLeafSelection';
import {
  CHAT_SLASH_DONE,
  chatStatusLines,
  type ChatSlashActions,
  type ChatStatusInput,
} from '@/features/chat/lib/chat-slash-commands';
import { readChatMutationError } from '@/features/chat/lib/chatMutationError';
import { persistAssistantFenceEdit } from '../lib/assistant-fence-persistence';
import { ASSISTANT_CONTENT_EDIT_METADATA_KEY } from '@agiworkforce/cloud-contracts';
import {
  applyAssistantFenceEdit,
  type AssistantFenceEdit,
} from '@agiworkforce/unified-chat/assistant-fence-edits';
import { NEW_CHAT_PATH, QUICK_ASK_PATH } from '../lib/new-chat-entry';
import {
  completionNotificationBody,
  completionNotificationTitle,
} from '../lib/completion-notification';
import { scheduleFromPromptHref } from '@/features/schedules/components/schedule-from-turn';
import { ConversationInstructionsDialog } from '../components/dialogs/ConversationInstructionsDialog';
import { freeQuotaSelection } from '../lib/free-quota-selection';
import {
  freeModelAttachmentKind,
  freeModelHandoffReplay,
  freeQuotaChatOffering,
  routeFreeModelTurn,
} from '../lib/free-model-handoff';
import type { NamedProviderNotice } from '@agiworkforce/compliance';
import {
  startCouncilTurn,
  useCouncilPanelStore,
  useCouncilTurns,
  useUnsettledCouncils,
} from '@/features/council';
import { CouncilRequestError } from '@/features/council/lib/council-client';
import { NamedProviderNoticeDialog } from '@/features/models/components/NamedProviderNoticeDialog';
import { useNamedProviderConsents } from '@/features/models/hooks/use-named-provider-consent';
import {
  NAMED_PROVIDER_CONSENT_REQUIRED_EVENT,
  freeModelNoticeFor,
  freeModelNotices,
  saveNamedProviderConsent,
  type NamedProviderConsentRequiredDetail,
} from '@/features/models/lib/named-provider-consent-client';
import { regenerateModelOptions as selectableRegenerateModelOptions } from '../lib/regenerate-model-options';
import { pickFreePoolModel } from '../lib/eligible-model';
import { useModelCatalogue } from '../lib/use-model-catalogue';
import { useTranslation } from 'react-i18next';
import { useCurrentUser, useSession } from '@/lib/identity/client';
import { createRequestAuthority, type RequestAuthority } from '@/lib/identity/request-authority';
import {
  useSessionSnapshot,
  type IdentitySessionSnapshot,
} from '@/lib/identity/useSessionSnapshot';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import {
  ToolApprovalProvider,
  ToolInputProvider,
  InteractiveCardResumeProvider,
  isInputTurnLive,
  saveMessageToDb,
  shownParentId,
} from '@/lib/hooks/useChatStream';
import { isMessageHeld, noteMessageUnsent } from '../lib/cached-transcript';
import { preloadTranscriptMarkdownWhenIdle } from '../lib/preload-transcript-markdown';
import {
  forgetUnsentQuestion,
  noteCorrectedQuestion,
  takeUnsentQuestions,
} from '../lib/unsent-questions';
import { parkUnsentDraft } from '../lib/parked-draft';
import { interactiveCardNeedsResume } from '@agiworkforce/cloud-contracts';
import { useChatStreamRuntime } from '../components/ChatStreamRuntimeProvider';
import {
  CONVERSATION_NOT_FOUND_MESSAGE,
  conversationUnavailableToastOptions,
} from '@/lib/conversation-load-error';
import { useConversations } from '@/lib/hooks/useConversations';
import {
  MAX_CHAT_ATTACHMENT_BYTES,
  ManagedCloudAgentRunHttpError,
  createManagedCloudAgentRunClient,
  managedCloudConversationPath,
  managedCloudMessagePath,
  type ManagedCloudChatAttachmentUploadStatus,
  type ManagedCloudMessageMark,
} from '@agiworkforce/cloud-contracts';
import { takeConversationSend } from '@agiworkforce/client-runtime';
import {
  describeUsageWindow,
  getWorstUsageWindow,
  readManagedUsageBuckets,
  useManagedUsageSummary,
} from '@/lib/hooks/useManagedUsageSummary';
import {
  effectiveRoutingProfile,
  routingPlanOf,
} from '@features/chat/lib/effective-routing-profile';
import { applyRoutingChoice, savedModelForNewChat } from '@features/chat/lib/routing-choice';
import { recordPickedModel, selectWithoutPicking } from '@features/chat/lib/last-picked-model';
import {
  canUseCapabilityWithCredits,
  LOWEST_PAID_PLAN_TIER,
  extraUsageCreditsOf,
  isAutoModeModelId,
  paywallLimitHeadline,
  SAFETY_DECLINED_ANSWER,
  selectUsageWarning,
} from '@agiworkforce/types';
import { translateUi } from '@agiworkforce/ui/translate';
import {
  ContinuedFromHeader,
  REGENERATE_NEEDS_QUESTION_MESSAGE,
  UsageWarningBanner,
  isVoiceSessionActive,
  useCapability,
  type ContinuedFromLinkProps,
} from '@agiworkforce/unified-chat';
import {
  isTemporaryConversationById,
  persistImageGenerationUserMessage,
  mediaPersistenceToken,
  persistImageGenerationAssistantMessage,
  requireImageMessagePersistence,
  imageGenerationFailureMetadata,
  imagePendingMetadata,
  imageRegenerationPendingMetadata,
  imageRevisionMetadata,
  persistPendingImageCard,
  saveUnderParent,
} from '../lib/imageGenerationPersistence';
import { addMediaAnswer, mediaRowParent } from '../lib/media-request-rows';
import { showMessageActionFailure } from '../lib/message-action-notice';
import { CHAT_MESSAGE_PERSISTENCE_TIMEOUT_MS } from '@shared/config/network';
import { runDurableImageGenerationTurn } from '../lib/durableImageGenerationTurn';
import { startVideoAfterTranscriptCommit } from '../lib/durableVideoGenerationTurn';
import { resolveVideoRetryInputs, videoInputKindOf } from '../lib/videoRetryInputs';
import {
  useChatStore,
  selectActiveLeafId,
  selectConversationAllRows,
  selectConversationMessages,
  selectIsConversationLoading,
  selectIsConversationStreaming,
  selectIsAgiWorkConversation,
  PENDING_CONVERSATION_KEY,
  DEFAULT_COMPOSER_TOGGLES,
  AGI_WORK_MODE,
  readMessageArrayPatch,
  type PendingImage,
} from '@shared/stores/web-chat-store';
import { noteConversationContinues } from '@shared/stores/conversation-continuity';
import { useStyleStore } from '@features/chat/stores/style-store';
import {
  blockRecoversOutsideChat,
  isAccountWideUsageBlock,
} from '@features/chat/stores/account-usage-block';
import { PERSONAL_GRANT_SUPPORT_PATH } from '@features/billing/lib/subscription-owner-presentation';
import {
  ProjectSourcesPanel,
  ProjectSourcesToggleButton,
} from '@features/projects/components/ProjectSourcesPanel';
import {
  ProjectAnswerSaveProvider,
  projectAnswerFileName,
  type ProjectAnswerSave,
} from '@features/projects/components/project-answer-save';
import { uploadProjectKnowledgeFile } from '@features/projects/services/project-knowledge-upload';
import { useLocalPersonalContextPrefetch } from '@features/chat/lib/local-personal-context';
import { conversationHoldsLocalTurns } from '@features/chat/lib/local-turn';
import { conversationHoldsLocalOrOwnKeyTurns } from '@features/chat/lib/local-origin';
import { mailScopeConversationId } from '@features/chat/lib/mail-scope-conversation';
import { CHATS_AND_TASKS_ROUTE } from '@features/chat/components/ChatsAndTasksList';
import {
  EMPTY_VARIANT_INFO,
  isUnbranchedThread,
  resolveLeafForSibling,
  resolveSurvivingLeaf,
  sameVariantInfoMap,
  stampLinearParents,
  subtreeIds,
  variantInfoByMessage,
  type VariantInfoByMessageId,
} from '../lib/messageThread';
import {
  resolveMessageVariantsBuildEnabled,
  resolveMessageVariantsEnabled,
} from '../lib/message-variants-gate';
import { useThinkingStore } from '@shared/stores/thinking-store';
import {
  resolveThinkingSendPolicy,
  resolveRequestedThinking,
  type Effort,
} from '@agiworkforce/types';
import { addCsrfHeaders } from '@/lib/client/csrf';
import {
  isSelectableModelId,
  resolveSelectableModelId,
  useModelStore,
} from '@shared/stores/model-store';
import { showReplyReadyNotification } from '@shared/lib/reply-ready-notification';
import { useMediaStore } from '@shared/stores/media-store';
import { TimeoutPresets } from '@shared/lib/error-utils';
import { useUIStore } from '@shared/stores/layout-store';
import { useShellLayout } from '@shared/components/layout/app-shell-layout';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import {
  LOCAL_MODEL_PROJECT_REFUSAL,
  resolveNewChatTemporary,
  temporaryChatAllowedIn,
} from '@/lib/temporary-chat-policy';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { isBillingPolicyReady } from '@shared/stores/billing-policy';
import { getBestAutoModeForTier } from '@shared/config/llm';
import { FREE_TRIAL_MODELS } from '@/lib/free-trial-config';
import {
  canAccessAutoRoutingProfileForTier,
  getBillingPlanPricing,
  getDefaultAutoRoutingProfile,
  conversationModelForRoutingChoice,
  routingProfileChoiceForAlias,
  summarizeSendPreview,
  type BillingPlanTier,
  CLOUD_WORK_MODE_AUTO,
  type CloudWorkModeRequest,
  type ProviderMode,
  type RoutingProfileChoice,
  type SendPreviewPresentation,
  hasSelfServeUpgradePath,
  isFreeBillingPlanTier,
} from '@agiworkforce/types';
import {
  accountInitial,
  emailDisplayName,
  normalizeDisplayName,
} from '@agiworkforce/utils/display-name';
import {
  Menu,
  Share2,
  PanelsTopLeft,
  Bell,
  CircleAlert,
  RefreshCw,
  X as XIcon,
  EyeOff,
  ExternalLink,
  SquarePen,
} from '@agiworkforce/icons';
import { Button, translateUiPlural } from '@agiworkforce/ui';
import { ShareConversationDialog } from '../components/share/ShareConversationDialog';
import { useArtifactCloudSync } from '../hooks/use-artifact-cloud-sync';
import { useBrowserReplyReadyPreference } from '../hooks/use-browser-reply-ready-preference';
import { useStore as useZustandStore } from 'zustand';
import { _sharedArtifactStore } from '../stores/artifacts-store';
import { useConversationBranches } from '../hooks/use-conversation-branches';
import { useConversationDraftSync } from '../hooks/use-conversation-draft-sync';
import { DraftConflictDialog } from '../components/DraftConflictDialog';
import { useExplicitMemoryCommands } from '../hooks/use-explicit-memory-commands';
import {
  releaseStagedChatAttachment,
  uploadChatAttachments,
  type KeptAfterCancel,
} from '../services/chat-attachment-upload';
import { useFocusFollowUp, focusFollowUpComposer } from '../hooks/use-focus-follow-up';
import { useKeyboardShortcuts } from '../hooks/use-keyboard-shortcuts';
import { KEYBOARD_SHORTCUT_DOCS } from '../hooks/use-keyboard-shortcuts';
import { openModelPicker } from '../lib/model-picker-trigger';
import { extractCodeBlocks } from '../utils/artifact-detector';
import { useStreamStallReport } from '../hooks/use-stream-stall-report';
import { useSearchJumpHighlight } from '../hooks/use-text-match-highlight';
import {
  Sheet,
  SheetContent,
  SheetTitle,
  MOBILE_NAV_DRAWER_WIDTH,
  Sidebar,
  keepOpenForMenuEscape,
  useConfirmAction,
  Popover,
  PopoverContent,
  PopoverTrigger,
  type SidebarSession,
  type SidebarNavItem,
  type SidebarProject,
} from '@agiworkforce/ui';
import { useAuthStore } from '@shared/stores/authentication-store';
import { useLogOut } from '@shared/hooks/useLogOut';
import { useToolPermissionsStore } from '@/features/connectors/stores/tool-permissions-store';
import { useSettingsModal } from '@features/settings/components/SettingsModalProvider';
import {
  resolveWebSettingsSection,
  SETTINGS_DEEP_LINK_QUERY_KEY,
} from '@features/settings/lib/web-settings-sections';
import { AccountMenuItems } from '@shared/components/layout/AccountMenuItems';
import {
  resolveAccountIdentity,
  type AccountIdentity,
} from '@shared/components/layout/account-identity';
import { GlobalSearchDialog } from '../components/dialogs/GlobalSearchDialog';
import { ComposerFeedbackDialog } from '../components/Composer/ComposerFeedbackDialog';
import { ComposerFooter } from '../components/Composer/ComposerFooter';
import { liveVoiceTurnMetadata } from '../lib/live-voice-turn-record';
import { KeyboardShortcutsDialog } from '../components/dialogs/KeyboardShortcutsDialog';
import { EnhancedExportDialog } from '../components/dialogs/EnhancedExportDialog';
import { printConversation } from '../lib/print-conversation';
import { copyConversationMarkdown } from '../lib/conversation-markdown';
import { ChatMessageList } from '../components/messages/ChatMessageList';
import { ConversationMailSendScope } from '../hooks/useMailSendCapability';
import {
  MessageInlineEditProvider,
  type MessageInlineEditController,
} from '../components/messages/MessageBubble';
import { ChatLoadingState } from '../components/messages/ChatLoadingState';
import { isMessageContentPending } from '../components/messages/message-content-pending';
import { ImageTranscriptRecoveryNotice } from '../components/ImageTranscriptRecoveryNotice';
import {
  ChatComposerNew,
  SEND_GUARD_BLOCKED,
  type ComposerAttachmentUploadAttempt,
  type ComposerCouncil,
  type ComposerSendResult,
  type ComposerStarterRequest,
} from '../components/Composer/ChatComposerNew';
import { GreetingBanner } from '../components/GreetingBanner/GreetingBanner';
import { HomeActiveTasks } from '../components/HomeActiveTasks';
import { HeaderUpgradeButton } from '../components/HeaderUpgradeButton';
import { HomeStarters } from '../components/HomeStarters/HomeStarters';
import { useNewChatDefaultModel } from '../hooks/use-new-chat-default-model';
import { usePlanReplacedModelNotice } from '../hooks/use-plan-replaced-model-notice';
import { SidebarWordmark } from '@shared/components/agi/SidebarWordmark';
import { focusDrawerItself } from '@shared/components/layout/drawer-focus';
import { ProductNoticeHost } from '@shared/components/ProductNoticeHost';
import { APP_NAV_DESTINATIONS, buildAppNavItems } from '@shared/components/layout/app-nav-items';
import { useAgentNavPins } from '@/features/agents/hooks/use-agent-nav-pins';
import {
  useAgentForThread,
  useAgentTurnPresence,
} from '@/features/agents/stores/agent-roster-store';
import {
  AgentThreadHeader,
  AgentThreadPanelToggle,
} from '@/features/agents/components/AgentThreadHeader';
import { AgentThreadIntro } from '@/features/agents/components/AgentThreadIntro';
import { useNavOverflow } from '@shared/components/layout/use-nav-overflow';
import { CODE_ROUTES } from '@/features/code/code-surface';
import { VoiceModeSurface, VOICE_SURFACE_VARIANT } from '../components/Voice/VoiceModeSurface';
import {
  exitVoiceSession,
  releaseVoiceSessionOnPageExit,
  type VoiceTranscriptTurn,
} from '@features/chat/hooks/use-voice-session';
import { VoiceHeaderLabel } from '../components/Voice/VoiceHeaderLabel';
import { VoiceActivityPanel } from '../components/Voice/VoiceActivityPanel';
import {
  enterVoiceSession,
  useVoiceModeActive,
  useVoiceSessionStore,
} from '../stores/voice-session-store';
import {
  conversationDeleteConfirm,
  conversationHref,
  conversationShareHref,
  projectDeleteConfirm,
  runSessionRowAction,
  toggleConversationArchive,
} from '@shared/components/layout/sidebar-session-actions';
import {
  projectShareHref,
  deleteProjectOptimistically,
  projectHref,
  projectNewChatHref,
  toggleProjectPin,
} from '@shared/components/layout/sidebar-project-actions';
import { toSidebarSessions } from '@shared/components/layout/sidebar-session-rows';
import { AccountFooter, AccountRail } from '@shared/components/layout/AccountFooter';
import { useIsWorkspaceAdmin } from '@shared/hooks/use-workspace-admin';
import {
  useDisabledWorkspaceFeatures,
  useWorkspacePolicy,
} from '@shared/hooks/use-workspace-policy';
import { resolveLimitedFreeMedia } from '../lib/free-media-choice';
import { useUnreadConversations } from '@shared/hooks/use-unread-conversations';
import {
  ConversationTitleMenu,
  ConversationTitlePlaceholder,
} from '../components/ConversationTitleMenu';
import { AgiWorkAutonomyNotice } from '../components/work-session/AgiWorkAutonomyNotice';
import { AGI_WORK_TITLE_SUFFIX } from '../lib/agi-work';
import { resolveTurnFailureNotice } from '../lib/turn-failure-notice';
import { useTurnErrorNotice } from '../hooks/use-turn-error-notice';
import {
  IMAGE_GENERATION_FAILED_CODE,
  isImageGenerationFailure,
  isIncompleteTurn,
  presentSafetyDeclinedTurn,
  turnNeedsTwoFactor,
} from '../lib/turn-error-notice';
import { TranscriptNotice } from '../components/messages/TranscriptNotice';
import { ContextWindowFullNotice } from '../components/ContextWindowFullNotice';
import { ApprovalInbox } from '../components/approvals/ApprovalInbox';
import { hasPendingApproval } from '../lib/pending-approval';
import { ApprovalDockProvider, useApprovalDockState } from '../components/approvals/ApprovalDock';
import { savedMessageId } from '../lib/pending-message-saves';
import { toastCopied } from '../lib/copied-toast';
import {
  WorkSessionPanel,
  WorkSessionToggleButton,
} from '../components/work-session/WorkSessionPanel';
import { OutputsPopoverButton } from '../components/work-session/OutputsPopover';
import { hasWorkSession, taskDockRunKey } from '../components/work-session/taskDockSummary';
import { ArtifactsPanel, ArtifactsToggleButton } from '../components/artifacts/ArtifactsPanel';
import { ArtifactPanelMemory } from '../components/artifacts/ArtifactPanelMemory';
import { ResearchPanel, ResearchToggleButton } from '../components/research/ResearchPanel';
import type { ResearchFollowUpHandler } from '../components/research/ResearchReportView';
import { useResearchPanelStore } from '../stores/research-panel-store';
import {
  CLOSED_SECONDARY_PANELS,
  isDockingSidePanel,
  resolveChatSidebarMode,
  resolveSecondaryPanel,
  usePanelSidebarLatch,
  type SecondaryPanel,
  type SecondaryPanelFlags,
} from './web-chat-layout';
import { useSidePanelWidth } from '../components/SidePanelResizeHandle';
import { ChatConversationBoundary } from '../components/ChatConversationBoundary';
import { ChatFailureNotice } from '../components/ChatFailureNotice';
import type {
  ResearchPlanDecision,
  ResearchPlanOptions,
} from '../components/research/ResearchActivity';
import {
  ResearchRunControlsProvider,
  type ResearchRunActionHandler,
  type ResearchRunControls,
} from '../components/research/research-run-controls';
import { AnswerUiFollowUpProvider } from '../components/messages/cards/answer-ui/answer-ui-follow-up';
import { useConnectors } from '@/features/connectors/hooks/use-connectors';
import { CONNECTORS } from '@/features/connectors/data/connectors';
import type { AgiWorkPlanDecision } from '../components/work-session/AgiWorkPlanReview';
import { CreateProjectDialog } from '../components/dialogs/CreateProjectDialog';
import { TimeFocusReminder } from '@/features/time-focus/TimeFocusReminder';
import Link from 'next/link';
import { toast } from 'sonner';
import { safeClipboard } from '@shared/utils/browser-utils';
import { useUpgradePlanFlow } from '@features/billing/hooks/useUpgradePlanFlow';
import {
  buildWebLocalToByokPreview,
  getByokTargetProviderLabel,
  resolveRegenerateBoundaryRefusal,
  routeLocalToByokSend,
  getProviderModeForModel,
  getConversationProviderMode,
  type WebHandoffContextCandidate,
  type WebLocalToByokPreview,
} from '../lib/localByokHandoff';
import { getRegenerateReplayDecision, replayToSendOptions } from '../lib/regenerateReplay';
import { replayMcpContext } from '../lib/mcp-context-summary';
import {
  approvedResearchSteps,
  completedResearchSteps,
  messagesAfterCount,
  researchReplayConfirmation,
  researchResumeSources,
} from '../utils/research-plan';
import { researchFollowUp } from '../utils/research-follow-up';
import {
  notifyJobComplete,
  PanelWindowPortal,
  useDetachablePanels,
  useLocalModelSelection,
} from '@/features/desktop-host';
import { buildAgiWorkGoalInput, type AgiWorkGoalInput } from '../utils/agiwork-plan';
import {
  planEditRollback,
  planRegenerateRollback,
  consumePendingEdit,
  type PendingEditRollback,
} from '../lib/pendingEdit';
import { runReplacingSend } from '../lib/replacingSend';
import {
  isBareChatLeftByRoute,
  isConversationListPending,
  isConversationRoutePending,
  isStaleActiveConversation,
} from '../lib/staleActiveConversation';
import type {
  Attachment,
  Conversation,
  Message,
  MessageMetadata,
} from '@shared/stores/web-chat-store';
import type { ChatSession } from '@shared/types';
import { describeModelSubstitution, type ModelSubstitution } from '@shared/stores/model-store';
import { useFreeModelPromotion } from '../hooks/use-free-model-promotion';
import { UnavailableModelNotice } from '../components/UnavailableModelNotice';
import { LocalByokHandoffDialog, type ChatMessage } from '@agiworkforce/unified-chat';
import { useFreeTrialStore } from '../stores/freeTrialStore';
import { useFreeLimitHydration } from '../hooks/use-free-limit-hydration';
import { useSavedUsageRefusal } from '../hooks/use-saved-usage-refusal';
import { cn } from '@shared/lib/utils';
import {
  useManagedCloudProjects,
  useProjectStore,
  ProjectSettingsDialog,
} from '@features/projects';
import {
  acknowledgeProjectChatHandoff,
  claimProjectChatHandoff,
  PROJECT_CHAT_HANDOFF_PARAM,
  PROJECT_CHAT_HANDOFF_SETTLE_MS,
  readProjectChatHandoff,
} from '@features/projects/lib/project-chat-handoff';
import { projectSourceAccess } from '@features/projects/lib/project-source-access';
import { unarchivedProjects } from '@features/projects/lib/unarchived-projects';
import { takeStagedLibraryAttachments } from '@features/library/lib/library-chat-handoff';
import type { ChatAttachmentStageTarget } from '@features/chat/hooks/use-staged-chat-attachments';
import {
  useMediaGeneration,
  cancelImageGenerations,
  IMAGE_CONTENT_POLICY_CODE,
  IMAGE_GENERATION_CANCELLED_CODE,
  IMAGE_GENERATION_TIMEOUT_CODE,
  IMAGE_JOB_IN_PROGRESS_CODE,
  IMAGE_NOT_STARTED_CODE,
  isImageRequestActive,
  MediaGenerationApiError,
  type GeneratedImageResult,
  type GenerateVideoOptions,
  type MediaPaywallRecoveryAction,
} from '@/lib/hooks/useMediaGeneration';
import type { VideoInputImages } from '@features/media/services/media-api-service';
import { classifyTaskLocally, requestsSeparateImageResources } from '@agiworkforce/routing';
import { routeVisualRequest } from '@features/chat/components/artifacts/structuredVisualArtifact';
import { explicitlyRequestsArtifact } from '@features/chat/lib/visual-intent';
import {
  IMAGE_MODEL_AUTOMATIC,
  IMAGE_MODELS,
  resolveImageGenerationRequestOptions,
  type ImageAspectRatio,
  type ImageEditRequest,
  type ImageRevisionRequest,
} from '../lib/imageGenerationOptions';
import { changesImageInConversation } from '../lib/imageEditIntent';
import { resolveMediaPaywallSlot, runMediaPaywallRecovery } from '../lib/mediaPaywallRecovery';
import { normalizeRequiredTier, paywallRecoveryLabel } from '../components/InlinePaywallCard';
import { useDocumentTitleSync } from '../components/DocumentTitleSync';
import {
  imageTranscriptMutationKeys,
  useImageTranscriptRecoveryStore,
  type ImagePromptTranscriptRecovery,
  type ImageTranscriptRecovery,
} from '../stores/image-transcript-recovery-store';
import { toUserMessage } from '@/lib/user-error-message';
import { onAppCommand, upgradeDialogArgsFrom } from '@shared/lib/app-commands';
import { subscribeNewProject } from '@shared/lib/new-project-command';
import { isDesktopHost } from '@/features/desktop-host/lib/host';
import { requestUsageResetReminder } from '@/features/chat/lib/usage-reset-reminder';
import { useProjectChatDefaults } from '@/features/projects/hooks/use-project-chat-defaults';
import type { McpContextSelection } from '@/features/connectors/lib/mcp-context-selection';
import {
  IN_FLIGHT_TURN_SETTLED_EVENT,
  announceTranscriptReread,
  type InFlightTurnSettledDetail,
} from '@/lib/hooks/inFlightTurnRecovery';

// A fresh [] each render changes the identity every time and defeats the
// memoization below, which is what the exhaustive-deps warning was pointing at.
const EMPTY_NAV_IDS: string[] = [];

const IMAGE_DONE_TITLE = 'Your image is ready';
const VIDEO_DONE_TITLE = 'Your video is ready';

type SendMeta = {
  /** 'auto' lets the server decide; 'agiwork' only for a task already under way or run again. */
  workMode?: CloudWorkModeRequest;
  /** Project scoping the send; threads into createConversation → project_id. */
  projectId?: string | null;
  webSearchEnabled?: boolean;
  /** `/search` on this turn: the server makes the search mandatory. */
  searchRequested?: boolean;
  thinkingEnabled?: boolean;
  thinkingEffort?: Effort;
  codeExecutionEnabled?: boolean;
  officeCreationEnabled?: boolean;
  officeOutputFormat?: ChatOutputFormat;
  /** Deep Research mode: server injects research system prompt and forces web search. */
  researchEnabled?: boolean;
  /** Set when a council answers this turn. */
  council?: ComposerCouncil;
  /** Output style hint (concise / formal / explanatory / normal). Omitted = normal. */
  styleMode?: string;
  /** Resolved Response-Style instruction (preset or custom) from StyleMenu. */
  styleInstruction?: string;
  /** Hidden output contract for an explicitly requested structured artifact. */
  artifactInstruction?: string;
  /** Model-only note naming files the draft refused; never part of the message text. */
  attachmentRefusalNote?: string;
  /** The report a question to a model on this device is about, as text it reads. */
  localReference?: string;
  /** Exact server-catalog skill name. */
  skillName?: string;
  mcpContext?: McpContextSelection;
  disabledConnectorIds?: string[];
  connectorToolsEnabled?: boolean;
  /** The goal of a task the turn must run. */
  agiWorkGoal?: AgiWorkGoalInput;
  /** Per-chat Memory override. False skips injecting and writing account memories for this turn. */
  memoryEnabled?: boolean;
  /** Exact promotional media offering selected for this generation turn. */
  modelOverrideId?: string;
  queuedFollowUp?: boolean;
};

type ReplacingTurn = {
  onTurnCommitted: (replacedOnServer: boolean) => void;
  replacesMessageIds: string[];
  userMessageParentId?: string | null;
};

type AttachmentUploadAttempt = ComposerAttachmentUploadAttempt & {
  meta?: SendMeta;
  ownerConversationId: string | null;
};

/** A file whose copy the server kept after its cancel came too late. */
type KeptAttachment = {
  file: File;
  kept: KeptAfterCancel;
  status: ComposerAttachmentUploadAttempt['statuses'][number];
  ownerConversationId: string | null;
  authority: RequestAuthority;
};

type KeptCopy = Pick<KeptAttachment, 'kept' | 'authority'>;

/** Only a large file the handshake offered can have a copy that outlives its cancel. */
function mayOutliveCancel(file: File): boolean {
  return (
    useBillingStore.getState().attachmentLimits?.largeFilesAvailable === true &&
    file.size > MAX_CHAT_ATTACHMENT_BYTES
  );
}

type NewImageGenerationTurn = Omit<ImagePromptTranscriptRecovery, 'phase' | 'status'> & {
  temporary: boolean;
  authority: RequestAuthority;
};

/**
 * Reentrancy key for a send issued before its conversation exists. All pre-create sends share it, which is exactly right -- two rapid
 * submits on the empty new-chat surface must not create two conversations --
 * while a send addressed to a real conversation is keyed by that id and can run
 * concurrently with any other chat's send.
 */
const NEW_CHAT_SEND_GUARD_KEY = '__new_conversation__';

/** Placeholder title every lazily created chat conversation starts with. */
const NEW_CHAT_TITLE = 'New Chat';
const STATUS_PAGE_HREF = '/status';
/** Placeholder titles the image / video harnesses create their conversation with. */
const IMAGE_GENERATION_TITLE = 'Image generation';
const VIDEO_GENERATION_TITLE = 'Video generation';

const AUTO_TITLE_PLACEHOLDERS: ReadonlySet<string> = new Set([
  NEW_CHAT_TITLE,
  IMAGE_GENERATION_TITLE,
  VIDEO_GENERATION_TITLE,
]);

/**
 * Read schedule for the server's two-stage title (see
 * app/api/chat/conversations/[id]/messages/route.ts): the server commits the
 * stage-1 truncation before it dispatches the turn to the model, and the
 * LLM-written title replaces it in the background a beat later. The reads start
 * when the turn is sent, not when the answer ends, and span the window both
 * writes land in.
 */
const SERVER_TITLE_READ_DELAYS_MS = [0, 1200, 3000] as const;

/** One return to a tab fires both a focus and a visibility event. */
const OPEN_CONVERSATION_REFRESH_MIN_GAP_MS = 1_000;
const SEARCH_JUMP_MOUNT_MAX_FRAMES = 90;
const SEARCH_JUMP_SETTLE_MAX_FRAMES = 180;

function failedImageRetryRequest(
  metadata: MessageMetadata | undefined,
  nowMs: number,
): ImageRevisionRequest | null {
  const prompt = metadata?.imageGenPrompt;
  if (!prompt) return null;
  const retryAtMs = metadata.imageRetryAt ? Date.parse(metadata.imageRetryAt) : Number.NaN;
  if (Number.isFinite(retryAtMs) && retryAtMs > nowMs) return null;
  return {
    prompt,
    aspectRatio: (metadata.imageGenAspect as ImageAspectRatio | undefined) ?? 'auto',
    ...(metadata.imageGenModel ? { modelId: metadata.imageGenModel } : {}),
  };
}

function clientFallbackTitle(firstUserContent: string): string {
  return clientProvisionalTitle(firstUserContent);
}

const BLOCKED_SEND_TOAST =
  'Your last message is still starting. This one was saved here, send it again in a moment.';
const REQUEST_PICTURES_NOT_SHOWN_TOAST =
  'Your picture could not be saved with your message. Your request is not affected.';
const PROJECT_TURN_NOT_STARTED_TOAST =
  'The project turn did not start. Your draft is ready to send again.';
const RESEARCH_RESUME_WHILE_STREAMING_MESSAGE =
  'Wait for the current reply to finish, then resume this research.';
const RESEARCH_RESUME_UNAVAILABLE_MESSAGE =
  'This research cannot be resumed here. Ask again to start a new run.';
const RESEARCH_RESUME_TOAST_ID = 'research-resume-refused';
const SEND_FINGERPRINT_FIELD_SEPARATOR = '|';
const SEND_FINGERPRINT_ATTACHMENT_SEPARATOR = ',';
const SEND_FINGERPRINT_ATTACHMENT_FIELD_SEPARATOR = ':';

/**
 * Identifies what a send call is trying to deliver, independent of which
 * conversation id it resolves to. Two collisions on the same guard key are
 * the SAME in-flight call (a literal double Enter/click) only when this also
 * matches; a different fingerprint means a distinct message arrived while
 * the first one is still starting, and must be handed back, not swallowed.
 */
function buildSendFingerprint(content: string, attachments?: File[]): string {
  const attachmentSignature = (attachments ?? [])
    .map((file) => `${file.name}${SEND_FINGERPRINT_ATTACHMENT_FIELD_SEPARATOR}${file.size}`)
    .join(SEND_FINGERPRINT_ATTACHMENT_SEPARATOR);
  return `${content}${SEND_FINGERPRINT_FIELD_SEPARATOR}${attachmentSignature}`;
}

/**
 * Notification-permission banner: offered at most once per browser. Mirrors
 * the persistence pattern in features/notifications/components/WebPushOptIn.tsx.
 */
const NOTIF_BANNER_STORAGE_KEY = 'agi.chat-notif-banner.resolved';

const VOICE_LIBRARY_NAV_ID = 'library';
const VOICE_CONNECTORS_SETTINGS_SECTION = 'connectors';
const VOICE_FOCUS_FADE_CLASS = 'pointer-events-none opacity-0 transition-opacity duration-moved';

function readNotifBannerResolved(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(NOTIF_BANNER_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function markNotifBannerResolved(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NOTIF_BANNER_STORAGE_KEY, 'true');
  } catch {
    // A browser with storage blocked just gets the banner again next session.
  }
}

async function fetchServerConversationTitle(
  conversationId: string,
  authToken: string,
): Promise<string | null> {
  // limit=1: this read only wants the conversation's title, not its transcript.
  const response = await fetch(`${managedCloudConversationPath(conversationId)}?limit=1`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { conversation?: { title?: string | null } };
  return data.conversation?.title?.trim() || null;
}

type PendingProviderNotice = {
  notice: NamedProviderNotice;
  // Absent when the server refused a turn that was already made. A send taken
  // from the follow-up queue is no longer in the composer, so declining the
  // notice has to hand its text back or it exists nowhere.
  send: {
    session: IdentitySessionSnapshot;
    content: string;
    attachments?: File[];
    meta?: SendMeta;
    conversationId: string | null;
    keptInComposer: boolean;
  } | null;
  offersAuto: boolean;
};

const HELD_QUEUED_MESSAGE_RETURNED_TOAST =
  'Your queued message was not sent. Its text is back in the message box.';
const HELD_QUEUED_ATTACHMENTS_DROPPED_TOAST =
  'Your queued message was not sent. Its text is back in the message box, and its attachments were not kept: attach them again to send it.';

type PendingByokHandoff = {
  sourceConversationId: string;
  conversationTitle: string;
  content: string;
  attachments?: File[];
  meta?: SendMeta;
  candidates: WebHandoffContextCandidate[];
};

/**
 * `/api/me` is the canonical identity source. Keep the compatibility auth
 * store only as a short-lived fallback while it finishes hydrating, never as
 * the preferred source for the account footer or checkout metadata.
 */
export function resolveChatAccountUser(
  canonicalUser: AccountIdentity | null,
  compatibilityUser: AccountIdentity | null,
  providerUser: AccountIdentity | null = null,
): AccountIdentity | null {
  return resolveAccountIdentity(canonicalUser, compatibilityUser, providerUser);
}

export function resolveChatAccountDisplay(
  user: AccountIdentity | null,
  subscriptionTier: BillingPlanTier | null | undefined,
  billingPolicyReady: boolean,
): {
  displayName: string;
  userInitial: string;
  tierLabel: string | null;
  showFreeUpgrade: boolean;
  isLoading: boolean;
} {
  // Shared normalisation (see @agiworkforce/utils/display-name): the identity
  // provider's stored casing is not a presentation decision.
  const rawName = user?.name?.trim() || emailDisplayName(user?.email);
  const displayName = rawName ? normalizeDisplayName(rawName) : undefined;

  // Billing readiness and identity readiness are two different fetches, and a
  // rate-limited or still-in-flight identity request must not surface as a
  // resolved account named "User": that reads as a real name, not a stalled
  // fetch. Every source (the canonical /api/me store, the compatibility
  // store, Clerk) that could produce a name is empty at once only while none
  // of them has ever resolved, so this stays the loading placeholder rather
  // than a settled empty state until one of them does.
  if (!displayName) {
    return {
      displayName: 'Loading account',
      userInitial: '…',
      tierLabel: null,
      showFreeUpgrade: false,
      isLoading: true,
    };
  }

  if (!billingPolicyReady || subscriptionTier == null) {
    return {
      displayName,
      userInitial: accountInitial(displayName),
      tierLabel: null,
      showFreeUpgrade: false,
      isLoading: false,
    };
  }

  return {
    displayName,
    userInitial: accountInitial(displayName),
    tierLabel: getBillingPlanPricing(subscriptionTier).label,
    showFreeUpgrade: isFreeBillingPlanTier(subscriptionTier),
    isLoading: false,
  };
}

export function toChatMessage(m: Message, conversationId: string): ChatMessage {
  const thinkingContent = m.metadata?.thinkingContent;
  const thinkingSteps = thinkingContent ? undefined : m.metadata?.thinkingSteps;
  const inputTokens = typeof m.inputTokens === 'number' ? m.inputTokens : undefined;
  const outputTokens = typeof m.outputTokens === 'number' ? m.outputTokens : undefined;
  const tokensUsed =
    inputTokens !== undefined || outputTokens !== undefined
      ? (inputTokens ?? 0) + (outputTokens ?? 0)
      : undefined;
  const routeLane = readRouteLane(m.routeLane) ?? readPersistedRouteLane(m.metadata);

  const metadata: Record<string, unknown> | undefined =
    m.metadata ||
    m.model ||
    m.fallbackReason ||
    routeLane ||
    m.requestedModel ||
    m.secretRedactionCount ||
    m.truncatedAttachments?.length ||
    m.turnDetachable !== undefined ||
    tokensUsed !== undefined
      ? {
          ...m.metadata,
          model: m.model ?? m.metadata?.model,
          ...(m.fallbackReason ? { fallbackReason: m.fallbackReason } : {}),
          ...(routeLane ? { routeLane } : {}),
          ...(m.requestedModel ? { requestedModel: m.requestedModel } : {}),
          ...(m.turnDetachable !== undefined ? { turnDetachable: m.turnDetachable } : {}),
          ...(m.secretRedactionCount ? { secretRedactionCount: m.secretRedactionCount } : {}),
          ...(m.truncatedAttachments?.length
            ? { truncatedAttachments: m.truncatedAttachments }
            : {}),
          ...(inputTokens !== undefined ? { inputTokens } : {}),
          ...(outputTokens !== undefined ? { outputTokens } : {}),
          ...(tokensUsed !== undefined ? { tokensUsed } : {}),
          thinkingSteps,
          isThinkingStreaming: m.metadata?.isThinkingStreaming,
          isSearching: m.metadata?.isSearching,
          searchResults: m.metadata?.searchResults,
          isExecutingCode: m.metadata?.isExecutingCode,
          codeExecutionResult: m.metadata?.codeExecutionResult,
          reaction: m.metadata?.reaction,
        }
      : undefined;

  return withDeclinedSentenceTranslated(
    presentSafetyDeclinedTurn({
      id: m.id,
      conversationId,
      role: m.role === 'system' ? 'assistant' : m.role,
      content: m.content,
      createdAt: m.createdAt,
      isStreaming: m.isStreaming,
      attachments: m.attachments,
      metadata,
    }),
  );
}

/**
 * The server ends a turn its provider blocked with the declined sentence in
 * English, and stores it that way so every later turn replays the same words.
 * The reader sees it in their own language, as a row saved before that change
 * already is.
 */
function withDeclinedSentenceTranslated(message: ChatMessage): ChatMessage {
  if (message.role !== 'assistant' || message.isStreaming) return message;
  if (typeof message.content !== 'string' || message.content.trim() !== SAFETY_DECLINED_ANSWER) {
    return message;
  }
  const translated = translateUi('errors', 'turn.safetyDeclined', SAFETY_DECLINED_ANSWER);
  return translated === message.content ? message : { ...message, content: translated };
}

export interface ChatMessageProjection {
  messages: ChatMessage[];
  patch: { previous: readonly ChatMessage[]; index: number } | null;
}

const chatMessageProjections = new WeakMap<
  readonly Message[],
  Map<string, ChatMessageProjection>
>();

export function projectChatMessages(
  source: readonly Message[],
  conversationId: string,
): ChatMessageProjection {
  const cached = chatMessageProjections.get(source)?.get(conversationId);
  if (cached) return cached;

  const sourcePatch = readMessageArrayPatch(source);
  const previousProjection = sourcePatch
    ? chatMessageProjections.get(sourcePatch.previous)?.get(conversationId)
    : undefined;
  let projection: ChatMessageProjection;

  if (
    sourcePatch &&
    previousProjection &&
    sourcePatch.index >= 0 &&
    sourcePatch.index < source.length &&
    previousProjection.messages.length === source.length
  ) {
    const messages = previousProjection.messages.slice();
    messages[sourcePatch.index] = toChatMessage(source[sourcePatch.index]!, conversationId);
    projection = {
      messages,
      patch: { previous: previousProjection.messages, index: sourcePatch.index },
    };
  } else {
    projection = {
      messages: source.map((message) => toChatMessage(message, conversationId)),
      patch: null,
    };
  }

  const byConversation = chatMessageProjections.get(source) ?? new Map();
  byConversation.set(conversationId, projection);
  chatMessageProjections.set(source, byConversation);
  return projection;
}

export function toChatSession(conversation: Conversation, messageCount: number): ChatSession {
  return {
    id: conversation.id,
    title: conversation.title,
    createdAt: new Date(conversation.createdAt),
    updatedAt: new Date(conversation.updatedAt),
    messageCount: conversation.messageCount ?? messageCount,
    isPinned: conversation.isPinned ?? false,
    isArchived: conversation.isArchived ?? false,
    isStarred: conversation.isStarred ?? false,
    tags: [],
    participants: [],
  };
}

/**
 * Answers with the leaf the route moved the reader to, which is the one thing this client
 * cannot work out for itself: it may hold a single page of a long conversation,
 * so the surviving sibling the server descends into can be a row it has never
 * seen. Null means the conversation has gone back to its linear reading, and
 * undefined that the route left the recorded leaf alone, which is no answer for a
 * reader here: another tab or device can have put it on a different version.
 */
async function deleteConversationMessage(params: {
  conversationId: string;
  messageId: string;
  authToken: string;
  subtree?: boolean;
  missingIsDeleted?: boolean;
}): Promise<string | null | undefined> {
  const headers = await addCsrfHeaders({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${params.authToken}`,
  });
  const response = await fetch(
    managedCloudMessagePath(params.conversationId, params.messageId, {
      ...(params.subtree === undefined ? {} : { subtree: params.subtree }),
    }),
    {
      method: 'DELETE',
      headers,
    },
  );

  if (params.missingIsDeleted && response.status === 404) return undefined;
  if (!response.ok) {
    throw new Error(await readChatMutationError(response, 'Failed to delete message'));
  }

  const body = (await response.json().catch(() => ({}))) as { activeLeafMessageId?: string | null };
  return body.activeLeafMessageId;
}

const MESSAGE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function keepTemporaryChat(params: {
  conversationId: string;
  title: string | null;
  messages: readonly Message[];
}): Promise<void> {
  const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
  const response = await fetch(`/api/chat/conversations/${params.conversationId}/keep`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...(params.title ? { title: params.title } : {}),
      messages: params.messages.map((message) => ({
        ...(MESSAGE_ID_PATTERN.test(message.id) ? { id: message.id } : {}),
        role: message.role,
        content: message.content,
        ...(message.model ? { model: message.model } : {}),
        ...(message.metadata ? { metadata: message.metadata } : {}),
      })),
    }),
  });
  if (!response.ok) {
    throw new Error(await readChatMutationError(response, 'This chat could not be saved.'));
  }
}

function describeKeptMessages(count: number): string {
  return translateUiPlural('chat', 'counts.messagesInChat', count, {
    one: 'The message in this chat',
    other: 'All {{count}} messages in this chat',
  });
}

const subscribeToMessageVariantsMode = () => () => {};

function useMessageVariantsEnabled(): boolean {
  return useSyncExternalStore(
    subscribeToMessageVariantsMode,
    resolveMessageVariantsEnabled,
    resolveMessageVariantsBuildEnabled,
  );
}

// Generic message-metadata patch (the route merges the body into
// messages.metadata and syncs it cross-device). Backs reactions and pins.
async function patchConversationMessageMetadata(params: {
  conversationId: string;
  messageId: string;
  patch: ManagedCloudMessageMark;
  authToken: string;
}): Promise<void> {
  const headers = await addCsrfHeaders({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${params.authToken}`,
  });
  const response = await fetch(
    `/api/chat/conversations/${params.conversationId}/messages/${params.messageId}`,
    {
      method: 'PATCH',
      headers,
      body: JSON.stringify(params.patch),
    },
  );

  if (!response.ok) {
    throw new Error(await readChatMutationError(response, 'Failed to update message'));
  }
}

interface VideoStartFailureProjection {
  applied: boolean;
  content: string;
  model?: string;
  provider?: 'google' | 'runway' | 'openrouter';
  metadata: MessageMetadata;
}

function readVideoStartFailureProjection(value: unknown): VideoStartFailureProjection {
  if (!value || typeof value !== 'object') throw new Error('Invalid video recovery response');
  const response = value as Record<string, unknown>;
  const message = response['message'];
  if (typeof response['applied'] !== 'boolean' || !message || typeof message !== 'object') {
    throw new Error('Invalid video recovery response');
  }
  const row = message as Record<string, unknown>;
  const rawMetadata = row['metadata'];
  if (!rawMetadata || typeof rawMetadata !== 'object' || Array.isArray(rawMetadata)) {
    throw new Error('Invalid video recovery metadata');
  }
  const metadata = rawMetadata as Record<string, unknown>;
  const status = metadata['videoStatus'];
  if (
    metadata['toolType'] !== 'video-generation' ||
    (status !== 'queued' &&
      status !== 'processing' &&
      status !== 'completed' &&
      status !== 'failed')
  ) {
    throw new Error('Invalid video recovery state');
  }
  const provider = row['provider'];
  const safeProvider =
    provider === 'google' || provider === 'runway' || provider === 'openrouter'
      ? provider
      : undefined;
  const safeMetadata: MessageMetadata = {
    toolType: 'video-generation',
    videoStatus: status,
    ...(typeof metadata['videoTaskId'] === 'string'
      ? { videoTaskId: metadata['videoTaskId'] }
      : {}),
    ...(typeof metadata['videoModel'] === 'string' ? { videoModel: metadata['videoModel'] } : {}),
    ...(metadata['videoProvider'] === 'google' ||
    metadata['videoProvider'] === 'runway' ||
    metadata['videoProvider'] === 'openrouter'
      ? { videoProvider: metadata['videoProvider'] }
      : {}),
    ...(typeof metadata['videoProgress'] === 'number'
      ? { videoProgress: metadata['videoProgress'] }
      : {}),
    ...(typeof metadata['videoUrl'] === 'string' ? { videoUrl: metadata['videoUrl'] } : {}),
    ...(typeof metadata['thumbnailUrl'] === 'string'
      ? { thumbnailUrl: metadata['thumbnailUrl'] }
      : {}),
    ...(typeof metadata['videoError'] === 'string' ? { videoError: metadata['videoError'] } : {}),
    ...(typeof metadata['videoRetryable'] === 'boolean'
      ? { videoRetryable: metadata['videoRetryable'] }
      : {}),
    ...(typeof metadata['videoAspect'] === 'string'
      ? { videoAspect: metadata['videoAspect'] }
      : {}),
    ...(typeof metadata['videoResolution'] === 'string'
      ? { videoResolution: metadata['videoResolution'] }
      : {}),
    ...(typeof metadata['videoDurationSecs'] === 'number'
      ? { videoDurationSecs: metadata['videoDurationSecs'] }
      : {}),
    ...(metadata['videoInputKind'] === 'first_frame' || metadata['videoInputKind'] === 'reference'
      ? { videoInputKind: metadata['videoInputKind'] }
      : {}),
  };
  return {
    applied: response['applied'],
    content: typeof row['content'] === 'string' ? row['content'] : '',
    ...(typeof row['model'] === 'string' ? { model: row['model'] } : {}),
    ...(safeProvider ? { provider: safeProvider } : {}),
    metadata: safeMetadata,
  };
}

async function persistDefiniteVideoStartFailure(params: {
  conversationId: string;
  messageId: string;
  publicError: string;
  authority: RequestAuthority;
}): Promise<VideoStartFailureProjection> {
  const headers = await addCsrfHeaders({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${await params.authority.getToken()}`,
  });
  const response = await params.authority.fetch(
    `/api/chat/conversations/${params.conversationId}/messages/${params.messageId}`,
    {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ videoStartFailure: { publicError: params.publicError } }),
    },
  );
  if (!response.ok) {
    const message = await readChatMutationError(response, 'Failed to recover video transcript');
    params.authority.assertCurrent();
    throw new Error(message);
  }
  const body = await response.json();
  params.authority.assertCurrent();
  return readVideoStartFailureProjection(body);
}

const MOBILE_NAV_DRAWER_ID = 'chat-mobile-navigation';

// `highlightMessage` arrives verbatim from the URL, so matching on the dataset
// value keeps a crafted id (quotes, brackets) out of a selector string it could
// otherwise break, which would throw a DOMException out of the effect below.
function findHighlightableMessageElement(messageId: string): HTMLElement | null {
  return (
    Array.from(document.querySelectorAll<HTMLElement>('[data-message-id]')).find(
      (element) => element.dataset['messageId'] === messageId,
    ) ?? null
  );
}

const AgentThreadPanel = onDemand(() =>
  import('@/features/agents/components/AgentThreadPanel').then((m) => m.AgentThreadPanel),
);

const CouncilPanel = onDemand(() =>
  import('@/features/council/components/CouncilPanel').then((m) => m.CouncilPanel),
);

interface WebChatPageProps {
  compact?: boolean;
}

function renderContinuedFromLink({ href, className, children }: ContinuedFromLinkProps) {
  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}

export default function WebChatPage({ compact = false }: WebChatPageProps) {
  useArtifactCloudSync();

  const { confirm: confirmDestructive, dialog: destructiveConfirmDialog } = useConfirmAction();

  // Only a handful of strings on this surface are translated. Display language
  // is chosen in Settings → General, which states that coverage honestly
  // instead of implying the whole chat UI switches language.
  const { t } = useTranslation(['chat', 'common']);
  const { getToken, isLoaded: authLoaded, userId } = useSession();
  const captureSessionSnapshot = useSessionSnapshot();
  const prestreamAuthoritiesRef = useRef(new Set<RequestAuthority>());
  const sendPageGenerationRef = useRef<object>({});
  useEffect(() => {
    const authorities = prestreamAuthoritiesRef.current;
    const generation = {};
    sendPageGenerationRef.current = generation;
    return () => {
      sendPageGenerationRef.current = {};
      for (const authority of authorities) authority.retire();
      authorities.clear();
    };
  }, []);
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const sendPagePathRef = useRef(pathname);
  const surfaceRootHref = compact ? QUICK_ASK_PATH : NEW_CHAT_PATH;
  const surfaceConversationHref = useCallback(
    (conversationId: string) => `${surfaceRootHref}/${conversationId}`,
    [surfaceRootHref],
  );
  const [conversationLeftForNewChat, leaveConversationForNewChat] = useOptimistic<string | null>(
    null,
  );
  const routeConversationId = conversationIdFromPath(pathname, surfaceRootHref);
  const urlConversationId =
    routeConversationId === conversationLeftForNewChat ? undefined : routeConversationId;
  sendPagePathRef.current = conversationLeftForNewChat ? surfaceRootHref : pathname;
  const highlightMessageId = searchParams?.get('highlightMessage') ?? null;
  useSearchJumpHighlight(highlightMessageId, searchParams?.get('highlightQuery') ?? null);
  const openSearchParam = searchParams?.get('search') ?? null;
  const openShareParam = searchParams?.get('share') ?? null;
  const starterPromptParam = searchParams?.get('starterPrompt') ?? null;
  const settingsSectionParam = searchParams?.get(SETTINGS_DEEP_LINK_QUERY_KEY) ?? null;

  const sidebarCollapsed = useUIStore((state) => state.sidebarCollapsed);
  const appHeaderRef = useRef<HTMLElement>(null);
  useWindowEdgeOffset(appHeaderRef);
  const setSidebarCollapsed = useUIStore((state) => state.setSidebarCollapsed);
  const sidebarWidth = useUIStore((state) => state.sidebarWidth);
  const setSidebarWidth = useUIStore((state) => state.setSidebarWidth);
  const shellLayout = useShellLayout();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const mobileNavTriggerRef = useRef<HTMLButtonElement>(null);
  const workSessionPanelOpen = useUIStore((state) => state.taskDockOpen);
  const setWorkSessionPanelOpen = useUIStore((state) => state.setTaskDockOpen);
  const openedTaskDockRunKey = useUIStore((state) => state.taskDockRunKey);
  const setOpenedTaskDockRunKey = useUIStore((state) => state.setTaskDockRunKey);
  // The task dock and the artifacts panel share the right slot, so this page
  // needs the artifact panel's own flag. Subscribed on the vanilla store with a
  // selector: `useArtifactsStore` re-renders this page on every artifact write.
  const artifactPanelOpen = useZustandStore(_sharedArtifactStore, (state) => state.panelOpen);
  const researchPanelOpen = useResearchPanelStore((state) => state.panelOpen);
  const setResearchPanelOpen = useCallback((open: boolean) => {
    const research = useResearchPanelStore.getState();
    if (research.panelOpen !== open) research.togglePanel();
  }, []);
  const detachablePanels = useDetachablePanels({
    enabled: !compact,
    workOpen: workSessionPanelOpen,
    setWorkOpen: setWorkSessionPanelOpen,
    researchOpen: researchPanelOpen,
    setResearchOpen: setResearchPanelOpen,
  });
  const councilPanelOpen = useCouncilPanelStore((state) => state.panelOpen);
  useEffect(() => {
    const { setAvailable } = useCouncilPanelStore.getState();
    setAvailable(!compact);
    return () => setAvailable(false);
  }, [compact]);
  const [projectSourcesOpen, setProjectSourcesOpen] = useState(false);
  const [agentPanelOpen, setAgentPanelOpen] = useState(false);
  const [activeSecondaryPanel, setActiveSecondaryPanel] = useState<SecondaryPanel | null>(null);
  const previousSecondaryPanels = useRef<SecondaryPanelFlags>(CLOSED_SECONDARY_PANELS);
  const secondaryPanelFlags = useMemo<SecondaryPanelFlags>(
    () => ({
      work: workSessionPanelOpen,
      research: researchPanelOpen,
      council: councilPanelOpen,
      artifacts: artifactPanelOpen,
      sources: projectSourcesOpen,
      agent: agentPanelOpen,
    }),
    [
      agentPanelOpen,
      artifactPanelOpen,
      councilPanelOpen,
      projectSourcesOpen,
      researchPanelOpen,
      workSessionPanelOpen,
    ],
  );

  useEffect(() => {
    const next = resolveSecondaryPanel(
      activeSecondaryPanel,
      previousSecondaryPanels.current,
      secondaryPanelFlags,
    );
    previousSecondaryPanels.current = secondaryPanelFlags;
    if (next !== activeSecondaryPanel) setActiveSecondaryPanel(next);
    if (next !== 'work' && workSessionPanelOpen) setWorkSessionPanelOpen(false);
    if (next !== 'research' && researchPanelOpen) {
      useResearchPanelStore.getState().closePanel();
    }
    if (next !== 'council' && councilPanelOpen) useCouncilPanelStore.getState().close();
    if (next !== 'artifacts' && artifactPanelOpen) {
      _sharedArtifactStore.getState().setPanelOpen(false);
    }
    if (next !== 'sources' && projectSourcesOpen) setProjectSourcesOpen(false);
    if (next !== 'agent' && agentPanelOpen) setAgentPanelOpen(false);
  }, [
    activeSecondaryPanel,
    agentPanelOpen,
    artifactPanelOpen,
    councilPanelOpen,
    projectSourcesOpen,
    researchPanelOpen,
    secondaryPanelFlags,
    setWorkSessionPanelOpen,
    workSessionPanelOpen,
  ]);

  const toggleSecondaryPanel = useCallback(
    (panel: SecondaryPanel) => {
      if ((panel === 'work' || panel === 'research') && detachablePanels.isDetached(panel)) {
        detachablePanels.focus(panel);
        return;
      }
      const isOpen = secondaryPanelFlags[panel] && activeSecondaryPanel === panel;
      setActiveSecondaryPanel(isOpen ? null : panel);
      setWorkSessionPanelOpen(!isOpen && panel === 'work');
      if (!isOpen && panel === 'research') useResearchPanelStore.getState().togglePanel();
      else if (researchPanelOpen) useResearchPanelStore.getState().closePanel();
      if (councilPanelOpen) useCouncilPanelStore.getState().close();
      if (!isOpen && panel === 'artifacts') _sharedArtifactStore.getState().togglePanel();
      else if (artifactPanelOpen) _sharedArtifactStore.getState().setPanelOpen(false);
      setProjectSourcesOpen(!isOpen && panel === 'sources');
      setAgentPanelOpen(!isOpen && panel === 'agent');
    },
    [
      activeSecondaryPanel,
      artifactPanelOpen,
      councilPanelOpen,
      detachablePanels,
      researchPanelOpen,
      secondaryPanelFlags,
      setWorkSessionPanelOpen,
    ],
  );

  const chatSidebarMode = resolveChatSidebarMode(shellLayout, activeSecondaryPanel !== null);
  const isNarrowViewport = chatSidebarMode === 'drawer';
  const sidebarUsesOverlay = chatSidebarMode !== 'persistent';
  const sidePanelWidth = useSidePanelWidth();
  const { shownCollapsed: sidebarShownCollapsed, toggleSidebar: handleToggleSidebar } =
    usePanelSidebarLatch({
      panelOpen:
        !compact && chatSidebarMode === 'persistent' && isDockingSidePanel(activeSecondaryPanel),
      sidebarCollapsed,
      setSidebarCollapsed,
      sidebarWidth,
      panelWidth: sidePanelWidth,
    });

  useEffect(() => {
    if (!sidebarUsesOverlay) setMobileNavOpen(false);
  }, [sidebarUsesOverlay]);

  // Hydrate server-persisted connector per-tool permission verdicts once when
  // signed in, so a "block/allow this tool" choice follows the user across
  // devices (the tool-approval timeline reads this store). Best-effort.
  useEffect(() => {
    if (!userId) return;
    void useToolPermissionsStore.getState().hydrateFromServer();
  }, [userId]);

  // Model from the model store · needed by the access gate below before the composer hooks.
  const availableModels = useModelStore((s) => s.availableModels);
  const selectedModelId = useModelStore((s) => s.selectedModelId);
  const setSelectedModelId = useModelStore((s) => s.setSelectedModelId);
  const billingSubscription = useBillingStore((s) => s.subscription);
  const billingPolicyReady = useBillingStore(isBillingPolicyReady);
  const subscriptionTier = billingSubscription?.tier ?? 'free';
  const creditsPay = useBillingStore((state) => state.creditsPay);
  const knownPlanTier = billingPolicyReady ? subscriptionTier : null;
  // Never temporarily downgrade a signed-in paid user while /api/me is still
  // hydrating, or a persisted Auto/paid selection would be replaced with the
  // Free workhorse after reload.
  const onFreePlan = billingPolicyReady && isFreeBillingPlanTier(subscriptionTier);
  // Free's own limits bind the page only while no bought credits can pay past them.
  const isWebsiteFreeTrial = onFreePlan && !creditsPay;
  const freeTrialModelId = getBestAutoModeForTier('free');
  const { ready: freeModelPromotionReady, promotion: freeModelPromotion } =
    useFreeModelPromotion(onFreePlan);
  const selectableOnFree = (modelId: string): boolean =>
    isAutoModeModelId(modelId) ||
    Boolean(freeQuotaSelection(modelId)) ||
    FREE_TRIAL_MODELS.includes(modelId) ||
    modelId === freeModelPromotion?.modelId;
  const validatedSelectedModelId = resolveSelectableModelId(selectedModelId);
  // The plan tier decides which cloud model a send may use. A model running on
  // this Mac is outside that question entirely: it spends no plan, so it is
  // resolved after the downgrade rather than through it.
  const cloudModelId =
    isWebsiteFreeTrial && !selectableOnFree(validatedSelectedModelId)
      ? freeTrialModelId
      : validatedSelectedModelId;
  const localModelSelection = useLocalModelSelection((state) => state.selected);
  const { runExplicitMemoryCommand, memoryCommandDialog } = useExplicitMemoryCommands();
  const activeModelId = localModelSelection?.id ?? cloudModelId;
  const selectedModel = availableModels.find((m) => m.id === activeModelId);
  const freeUsageLimitReached =
    useFreeTrialStore((s) => s.limitReached) && localModelSelection === null;
  const isTrialExhausted =
    isWebsiteFreeTrial &&
    !freeQuotaSelection(activeModelId) &&
    activeModelId !== freeModelPromotion?.modelId &&
    freeUsageLimitReached;

  useEffect(() => {
    if (!isWebsiteFreeTrial || !freeModelPromotionReady) return;
    // Free users may pick any model in the free tool set; only snap back to the
    // default when they're on something outside the set.
    if (
      !isAutoModeModelId(selectedModelId) &&
      !freeQuotaSelection(selectedModelId) &&
      !FREE_TRIAL_MODELS.includes(selectedModelId) &&
      selectedModelId !== freeModelPromotion?.modelId
    ) {
      selectWithoutPicking(() => setSelectedModelId(freeTrialModelId));
    }
  }, [
    freeModelPromotion?.modelId,
    freeModelPromotionReady,
    freeTrialModelId,
    isWebsiteFreeTrial,
    selectedModelId,
    setSelectedModelId,
  ]);

  const [composerPrefill, setComposerPrefill] = useState<string | undefined>(undefined);
  const handleComposerPrefillConsumed = useCallback(() => setComposerPrefill(undefined), []);
  const [starterRequest, setStarterRequest] = useState<ComposerStarterRequest | undefined>(
    undefined,
  );
  const handleStarterRequest = useCallback(
    (kind: ComposerStarterRequest['kind']) =>
      setStarterRequest((previous) => ({ id: (previous?.id ?? 0) + 1, kind })),
    [],
  );

  // /welcome hands off the chosen starter prompt through this query param
  // rather than component state, since the wizard and the composer live on
  // different pages. Consumed once, then stripped so it never lingers on
  // reload, back navigation, or a shared link.
  useEffect(() => {
    if (!starterPromptParam) return;
    setComposerPrefill(starterPromptParam);
    const url = new URL(window.location.href);
    url.searchParams.delete('starterPrompt');
    router.replace(url.pathname + url.search);
  }, [starterPromptParam, router]);

  const pendingEditRollbackRef = useRef<PendingEditRollback | null>(null);
  const sendReplacingMessagesRef = useRef<
    | ((
        rollbackIds: string[],
        send: (replacing: ReplacingTurn) => Promise<boolean>,
      ) => Promise<boolean>)
    | null
  >(null);

  const activeSendCountRef = useRef(0);
  const claimSendWindow = useCallback(() => {
    activeSendCountRef.current += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      activeSendCountRef.current = Math.max(0, activeSendCountRef.current - 1);
    };
  }, []);

  // DOUBLE-SUBMIT GUARD (streaming/approval cluster Finding 7): mirrors mobile's
  // ChatInput.tsx `sendPendingRef` -- ChatComposerNew's own `isLoading || disabled`
  // check in handleSubmit only blocks a SECOND click once the store's
  // `isLoading` has round-tripped through a React render, but `sendContent` is
  // an async function whose body runs SYNCHRONOUSLY up to its first `await` --
  // so a synchronous check at the very top closes the double-submit window with
  // zero render latency, without needing a second ref in the composer.
  //
  // Keyed per conversation: the guard is held for the whole stream, so one
  // shared flag would silently drop a send in any other conversation.
  const sendingConversationsRef = useRef<Set<string>>(new Set());
  // What each currently-claimed guard key is sending, so a collision can tell
  // a literal resubmit (swallow it, see the comment above) apart from a
  // different message that landed on the same key -- see the guard-key
  // resolution comment inside sendContent for why the key itself can change
  // between the first send and a second one racing behind it.
  const inFlightSendFingerprintsRef = useRef<Map<string, string>>(new Map());
  // Client ids a new chat painted its turn under before the server saved it.
  // One stays on screen when the save failed after the turn was painted, and
  // the next send there must still create the conversation, not post to an id
  // the server never issued.
  const unsavedPlaceholderIdsRef = useRef<Set<string>>(new Set());
  const savedConversationIdOf = useCallback(
    (id: string | null | undefined): string | null =>
      id && !unsavedPlaceholderIdsRef.current.has(id) ? id : null,
    [],
  );
  // Set synchronously, inside the guard-collision branch below, before
  // `sendContent`'s first `await` -- so `handleSend` can read it the instant
  // its own synchronous call into `sendContent` returns, without waiting on
  // the async function's Promise. `onSend`'s contract is a SYNCHRONOUS
  // `false` for "the composer must not clear itself"; `sendContent` resolves
  // that decision asynchronously in general, but the guard-collision case
  // resolves it before any await, so this ref is the one case that can honor
  // the contract instead of discarding it through `void sendContent(...)`.
  const lastSendGuardBlockedRef = useRef(false);
  // Conversations whose auto-title read has already been started. The effect below
  // re-runs on every `conversations` change, including the one its own adoption
  // causes, so without this it would start a second read pass mid-flight.
  const autoTitledConversationsRef = useRef<Set<string>>(new Set());
  const manualTitleEditsRef = useRef<Map<string, number>>(new Map());
  const provisionalTitlesRef = useRef<Map<string, string>>(new Map());

  const [composerClearSignal, setComposerClearSignal] = useState(0);
  const [restoredAttachments, setRestoredAttachments] = useState<File[] | null>(null);
  const [attachmentUploadAttempts, setAttachmentUploadAttempts] = useState<
    AttachmentUploadAttempt[]
  >([]);
  const handleRestoredAttachmentsConsumed = useCallback(() => setRestoredAttachments(null), []);
  const attachmentUploadControllersRef = useRef(new Map<string, AbortController>());
  const [keptAttachments, setKeptAttachments] = useState<KeptAttachment[]>([]);
  const keptAttachmentsRef = useRef(keptAttachments);
  const changeKeptAttachments = useCallback(
    (change: (rows: KeptAttachment[]) => KeptAttachment[]) => {
      keptAttachmentsRef.current = change(keptAttachmentsRef.current);
      setKeptAttachments(keptAttachmentsRef.current);
    },
    [],
  );
  const keptCopiesRef = useRef(new WeakMap<File, KeptCopy>());
  const heldBackFilesRef = useRef(new Map<string, File[]>());

  const showKeptCopies = useCallback(
    (files: readonly File[], ownerConversationId: string | null, replaceRows: boolean) => {
      const shown = files.flatMap((file): KeptAttachment[] => {
        const copy = keptCopiesRef.current.get(file);
        if (!copy) return [];
        if (!replaceRows && keptAttachmentsRef.current.some((row) => row.file === file)) return [];
        return [
          {
            file,
            kept: copy.kept,
            status: { phase: copy.kept.attachment ? 'ready' : 'verifying' },
            ownerConversationId,
            authority: copy.authority,
          },
        ];
      });
      if (shown.length === 0) return;
      changeKeptAttachments((current) => [
        ...current.filter((row) => !shown.some((entry) => entry.file === row.file)),
        ...shown,
      ]);
      for (const row of shown) {
        if (row.status.phase !== 'verifying') continue;
        row.kept.settle(row.authority).then(
          (outcome) => {
            const stillShown = (entry: KeptAttachment) =>
              entry.file === row.file && entry.kept === row.kept;
            if (!keptAttachmentsRef.current.some(stillShown)) return;
            if (outcome.state === 'refused') toast.error(outcome.message);
            changeKeptAttachments((current) =>
              current.map((entry): KeptAttachment =>
                !stillShown(entry)
                  ? entry
                  : {
                      ...entry,
                      status:
                        outcome.state === 'ready'
                          ? { phase: 'ready' }
                          : { phase: 'failed', error: outcome.message, retryable: false },
                    },
              ),
            );
          },
          () =>
            changeKeptAttachments((current) =>
              current.filter((entry) => entry.file !== row.file || entry.kept !== row.kept),
            ),
        );
      }
    },
    [changeKeptAttachments],
  );

  const showKeptAttachments = useCallback(
    (
      kept: readonly KeptAfterCancel[],
      ownerConversationId: string | null,
      authority: RequestAuthority,
    ) => {
      for (const entry of kept) keptCopiesRef.current.set(entry.file, { kept: entry, authority });
      showKeptCopies(
        kept.map((entry) => entry.file),
        ownerConversationId,
        true,
      );
    },
    [showKeptCopies],
  );

  /** Kept copies go back as their own rows, so removing one deletes it; the rest are returned. */
  const keepCopiesAsRows = useCallback(
    (files: readonly File[], ownerConversationId: string | null): File[] => {
      showKeptCopies(files, ownerConversationId, false);
      return files.filter((file) => !keptCopiesRef.current.has(file));
    },
    [showKeptCopies],
  );

  const discardKeptCopy = useCallback((file: File) => {
    const copy = keptCopiesRef.current.get(file);
    if (!copy) return;
    keptCopiesRef.current.delete(file);
    copy.kept.discard(copy.authority).catch((error: unknown) => {
      if (!copy.authority.isCurrent()) return;
      toast.error(
        toUserMessage(error, `Could not delete ${file.name}. Delete it in your Library.`),
      );
    });
  }, []);

  const updateAttachmentUploadStatus = useCallback(
    (attemptId: string, status: ManagedCloudChatAttachmentUploadStatus) => {
      setAttachmentUploadAttempts((current) =>
        current.map((attempt) => {
          if (attempt.id !== attemptId || !attempt.statuses[status.index]) return attempt;
          const statuses = [...attempt.statuses];
          statuses[status.index] = {
            phase: status.phase,
            ...(status.error ? { error: status.error } : {}),
            ...(status.retryable === undefined ? {} : { retryable: status.retryable }),
          };
          return { ...attempt, statuses };
        }),
      );
    },
    [],
  );

  const failAttachmentUploadAttempt = useCallback((attemptId: string, error: string) => {
    setAttachmentUploadAttempts((current) =>
      current.map((attempt) => {
        if (attempt.id !== attemptId) return attempt;
        if (attempt.statuses.some((status) => status.phase === 'failed')) return attempt;
        const index = attempt.statuses.findIndex((status) => status.phase !== 'complete');
        if (index < 0) return attempt;
        const statuses = [...attempt.statuses];
        statuses[index] = { phase: 'failed', error };
        return { ...attempt, statuses };
      }),
    );
  }, []);

  useEffect(() => {
    if (routeConversationId) return;
    const staged = takeStagedLibraryAttachments();
    if (staged) setRestoredAttachments(staged);
  }, [routeConversationId]);
  const [isUserTyping, setIsUserTyping] = useState(false);
  const [bareChatSessionId, setBareChatSessionId] = useState<string | null>(null);
  const [pendingByokHandoff, setPendingByokHandoff] = useState<PendingByokHandoff | null>(null);
  const [pendingProviderNotice, setPendingProviderNotice] = useState<PendingProviderNotice | null>(
    null,
  );
  const pendingProviderNoticeRef = useRef(pendingProviderNotice);
  pendingProviderNoticeRef.current = pendingProviderNotice;
  const freeModelProviderNotices = useMemo(() => freeModelNotices(), []);
  const { statusOf: providerConsentStatusOf } = useNamedProviderConsents(freeModelProviderNotices);
  useEffect(() => {
    const onRequired = (event: Event) => {
      const { providerId, modelId } = (event as CustomEvent<NamedProviderConsentRequiredDetail>)
        .detail;
      const notice = freeModelProviderNotices.find((entry) => entry.providerId === providerId);
      if (!notice) return;
      setPendingProviderNotice(
        (current) =>
          current ?? { notice, send: null, offersAuto: freeQuotaChatOffering(modelId) !== null },
      );
    };
    window.addEventListener(NAMED_PROVIDER_CONSENT_REQUIRED_EVENT, onRequired);
    return () => window.removeEventListener(NAMED_PROVIDER_CONSENT_REQUIRED_EVENT, onRequired);
  }, [freeModelProviderNotices]);
  const [selectedHandoffContextIds, setSelectedHandoffContextIds] = useState<string[]>([]);
  const [handoffPreview, setHandoffPreview] = useState<WebLocalToByokPreview | null>(null);
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [isBuildingHandoff, setIsBuildingHandoff] = useState(false);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  // Whether CreateProjectDialog was opened from the composer picker (select the
  // new project as chat scope) vs the sidebar (navigate to the project page).
  const [createProjectFromComposer, setCreateProjectFromComposer] = useState(false);
  const imageTranscriptRecoveries = useImageTranscriptRecoveryStore((state) => state.recoveries);
  const setImageTranscriptRecovery = useImageTranscriptRecoveryStore((state) => state.setRecovery);
  const removeImageTranscriptRecovery = useImageTranscriptRecoveryStore(
    (state) => state.removeRecovery,
  );
  const removeImageTranscriptRecoveriesForMessages = useImageTranscriptRecoveryStore(
    (state) => state.removeRecoveriesForMessages,
  );
  const tryAcquireImageTranscriptMutation = useImageTranscriptRecoveryStore(
    (state) => state.tryAcquireMutation,
  );
  const releaseImageTranscriptMutation = useImageTranscriptRecoveryStore(
    (state) => state.releaseMutation,
  );
  const isImageTranscriptMutationInFlight = useImageTranscriptRecoveryStore(
    (state) => state.isMutationInFlight,
  );

  const [searchDialogOpen, setSearchDialogOpen] = useState(false);
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [conversationLoadFailure, setConversationLoadFailure] = useState<{
    conversationId: string;
    message: string;
  } | null>(null);
  const [keyboardShortcutsOpen, setKeyboardShortcutsOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  // Project settings dialog state (opened from sidebar row context menu)
  const [projectSettingsId, setProjectSettingsId] = useState<string | null>(null);

  // Web-specific hooks for the sidebar footer slot.
  const { user: identityUser } = useCurrentUser();
  const isWorkspaceAdmin = useIsWorkspaceAdmin();
  const disabledFeatures = useDisabledWorkspaceFeatures();
  const mediaWorkspacePolicy = useWorkspacePolicy();
  const fastModeDisabledByWorkspace = disabledFeatures.includes('fast_mode');
  const { isUnread, toggleUnread } = useUnreadConversations();
  const { user: compatibilityUser, logout } = useAuthStore();
  const canonicalUser = useBillingStore((s) => s.user);
  const clerkAccountUser = useMemo<AccountIdentity | null>(() => {
    if (!identityUser) return null;
    const name =
      identityUser.fullName ||
      [identityUser.firstName, identityUser.lastName].filter(Boolean).join(' ') ||
      identityUser.username ||
      undefined;
    const email = identityUser.email ?? identityUser.emails[0];
    return {
      id: identityUser.id,
      ...(name ? { name } : {}),
      ...(email ? { email } : {}),
    };
  }, [identityUser]);
  const user = resolveChatAccountUser(canonicalUser, compatibilityUser, clerkAccountUser);
  const subscription = useBillingStore((s) => s.subscription);
  // Skills, Plugins, and Connectors live in the Settings modal (single home).
  const { openSettings, prepareSettings } = useSettingsModal();

  const {
    projects: storeProjects,
    isReady: projectsReady,
    retry: refreshProjects,
  } = useManagedCloudProjects();
  const updateProjectInStore = useProjectStore((s) => s.updateProject);
  const removeProjectFromStore = useProjectStore((s) => s.removeProject);
  const setStoreProjects = useProjectStore((s) => s.setProjects);

  // Active project for the NEXT new chat. The shared store's activeProjectId is
  // the canonical selection (the /projects pages already write it); the composer
  // "Project or folder" picker reads/writes the same field, and createConversation
  // below threads it into POST /api/chat/conversations as projectId.
  const activeProjectId = useProjectStore((s) => s.activeProjectId);
  const setActiveProject = useProjectStore((s) => s.setActiveProject);

  const urlProjectId = searchParams?.get('projectId') ?? null;
  const urlProjectHandoffId = searchParams?.get(PROJECT_CHAT_HANDOFF_PARAM) ?? null;
  useEffect(() => {
    if (urlProjectId) setActiveProject(urlProjectId);
  }, [urlProjectId, setActiveProject, projectsReady]);

  // Map store Project[] -> SidebarProject[] (no starred->pinned: use starred as pinned proxy)
  const sidebarProjects = useMemo<SidebarProject[]>(
    () =>
      unarchivedProjects(storeProjects).map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        accentColor: p.accentColor,
        iconEmoji: p.iconEmoji,
        description: p.description,
        // Use starred as the pinned signal (no dedicated pinned field on Project)
        pinned: p.starred ?? false,
        access: projectSourceAccess(p),
      })),
    [storeProjects],
  );

  // Open the conversation-search dialog when arriving with ?search=true (the
  // command-palette "Search Conversations" action navigates here), then strip
  // the param so it isn't sticky on close/reload.
  useEffect(() => {
    if (openSearchParam !== 'true') return;
    setSearchDialogOpen(true);
    const next = new URLSearchParams(Array.from(searchParams?.entries() ?? []));
    next.delete('search');
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : (pathname ?? '/chat'), { scroll: false });
  }, [openSearchParam, searchParams, router, pathname]);

  useEffect(() => {
    if (openShareParam !== 'true' || !urlConversationId) return;
    setShareDialogOpen(true);
    const next = new URLSearchParams(Array.from(searchParams?.entries() ?? []));
    next.delete('share');
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : (pathname ?? conversationHref(urlConversationId)), {
      scroll: false,
    });
  }, [openShareParam, pathname, router, searchParams, urlConversationId]);

  useEffect(() => {
    if (!settingsSectionParam) return;
    const section = resolveWebSettingsSection(settingsSectionParam, isDesktopHost());
    if (section === null) return;
    openSettings(section);
    const next = new URLSearchParams(Array.from(searchParams?.entries() ?? []));
    next.delete(SETTINGS_DEEP_LINK_QUERY_KEY);
    const qs = next.toString();
    const base = qs ? `${pathname}?${qs}` : (pathname ?? '/chat');
    router.replace(`${base}${window.location.hash}`, { scroll: false });
  }, [settingsSectionParam, searchParams, openSettings, router, pathname]);

  // Listen for sidebar-dispatched events so keyboard shortcuts and Cmd+K still work
  // regardless of which component dispatches them.
  useEffect(() => {
    const stopSearch = onAppCommand('open-search', () => setSearchDialogOpen(true));
    const stopShortcuts = onAppCommand('open-shortcuts', () => setKeyboardShortcutsOpen(true));
    const stopFeedback = onAppCommand('open-feedback', () => setFeedbackOpen(true));
    return () => {
      stopSearch();
      stopShortcuts();
      stopFeedback();
    };
  }, []);

  /**
   * Route ownership must win immediately, before the async conversation loader
   * updates `activeConversationId`. Otherwise the first render after selecting
   * chat B still reflects chat A's loading/streaming state and briefly shows
   * A's Stop button in B's composer.
   */
  const displayedConversationId = urlConversationId ?? bareChatSessionId;
  const councilPanelChat = useRef(displayedConversationId);
  useEffect(() => {
    if (councilPanelChat.current === displayedConversationId) return;
    councilPanelChat.current = displayedConversationId;
    useCouncilPanelStore.getState().close();
  }, [displayedConversationId]);
  const previousUrlConversationIdRef = useRef(urlConversationId);
  useEffect(() => {
    const previousUrlConversationId = previousUrlConversationIdRef.current;
    previousUrlConversationIdRef.current = urlConversationId;
    if (
      isBareChatLeftByRoute({ previousUrlConversationId, urlConversationId, bareChatSessionId })
    ) {
      setBareChatSessionId(null);
    }
  }, [urlConversationId, bareChatSessionId]);
  const threadAgent = useAgentForThread(compact ? null : displayedConversationId);
  useEffect(() => {
    if (!threadAgent && agentPanelOpen) setAgentPanelOpen(false);
  }, [agentPanelOpen, threadAgent]);
  const liveAttachmentUploadAttempt =
    attachmentUploadAttempts.find(
      (attempt) => attempt.ownerConversationId === displayedConversationId,
    ) ?? null;
  const displayedKeptAttachments = useMemo(
    () => keptAttachments.filter((row) => row.ownerConversationId === displayedConversationId),
    [displayedConversationId, keptAttachments],
  );
  const keptAttachmentAttempt = useMemo<AttachmentUploadAttempt | null>(
    () =>
      displayedKeptAttachments.length === 0
        ? null
        : {
            id: `kept-attachments-${displayedConversationId ?? 'new-chat'}`,
            content: '',
            files: displayedKeptAttachments.map((row) => row.file),
            statuses: displayedKeptAttachments.map((row) => row.status),
            ownerConversationId: displayedConversationId,
          },
    [displayedConversationId, displayedKeptAttachments],
  );
  const attachmentUploadAttempt = liveAttachmentUploadAttempt ?? keptAttachmentAttempt;
  const displayedImageTranscriptRecoveries = useMemo(
    () =>
      Object.values(imageTranscriptRecoveries).filter(
        (recovery) => recovery.conversationId === displayedConversationId,
      ),
    [displayedConversationId, imageTranscriptRecoveries],
  );
  // Streaming send + store state
  const {
    sendMessage,
    stopGeneration,
    continueGeneration,
    resumeInteractiveCardTurn,
    resolveToolApproval,
    resolveToolInput,
    steerActiveTurn,
  } = useChatStreamRuntime();
  const isStreaming = useChatStore(selectIsConversationStreaming(displayedConversationId));
  useAgentTurnPresence(threadAgent?.id ?? null, isStreaming);
  const isLoading = useChatStore(selectIsConversationLoading(displayedConversationId));

  // Shared with WebAppShell's account menu (useUpgradePlanFlow) so the
  // dialog, mid-cycle confirm, and the real Stripe checkout call cannot
  // drift between the two surfaces.
  const { openUpgradeDialog: handleOpenUpgradeDialog, upgradeDialogs } = useUpgradePlanFlow({
    user,
    subscription,
    currentTier: subscription?.tier,
    billingPolicyReady,
    openSettings,
  });
  useEffect(
    () =>
      onAppCommand('open-upgrade', (detail) =>
        handleOpenUpgradeDialog(...upgradeDialogArgsFrom(detail)),
      ),
    [handleOpenUpgradeDialog],
  );

  const openSupport = useCallback(() => router.push(PERSONAL_GRANT_SUPPORT_PATH), [router]);

  const handlePaywallRecovery = useCallback(
    (_messageId: string, requiredTier: string, recoveryAction: MediaPaywallRecoveryAction) => {
      runMediaPaywallRecovery(
        { recoveryAction, requiredTier },
        {
          openSettings,
          openUpgrade: handleOpenUpgradeDialog,
          openSupport,
        },
      );
    },
    [handleOpenUpgradeDialog, openSettings, openSupport],
  );

  /*
   * Account-wide capacity the plan has spent. It is store state rather than a
   * message's metadata because it survives the turn that hit it, the
   * conversation it happened in, and the remount that opening another chat
   * performs; every next send is refused the same way until the account state
   * changes. The stream hook clears it the moment a send is accepted.
   */
  const accountUsageBlock = useChatStore((state) => state.accountUsageBlock);
  const refreshBillingUser = useBillingStore((state) => state.refreshUser);
  // A refusal while credits pay means the balance ended: read it again, so what
  // it opened closes on the page too.
  useEffect(() => {
    if (accountUsageBlock && creditsPay) void refreshBillingUser();
  }, [accountUsageBlock, creditsPay, refreshBillingUser]);
  const composerUsageBlock = useMemo(() => {
    if (!accountUsageBlock) return undefined;
    const resetAt =
      accountUsageBlock.showResetTime && accountUsageBlock.resetAt ? accountUsageBlock.resetAt : '';
    const requiredTier = normalizeRequiredTier(
      accountUsageBlock.requiredTier || LOWEST_PAID_PLAN_TIER,
    );
    const recoveryAction = accountUsageBlock.recoveryAction ?? 'upgrade';
    return {
      reason: accountUsageBlock.reason || paywallLimitHeadline(accountUsageBlock.feature),
      ...(blockRecoversOutsideChat(accountUsageBlock) ? { allowsRetry: true } : {}),
      ...(resetAt ? { resetAt } : {}),
      ...(resetAt && !isDesktopHost()
        ? { onRemindAtReset: () => requestUsageResetReminder(resetAt) }
        : {}),
      ...(recoveryAction === 'top_up' &&
      subscription?.tier &&
      !isFreeBillingPlanTier(subscription.tier)
        ? { creditTopUpTier: subscription.tier }
        : {}),
      ...(accountUsageBlock.showUpgradeCta === false
        ? {}
        : {
            actionLabel: paywallRecoveryLabel(recoveryAction, requiredTier),
            onRecover: () =>
              runMediaPaywallRecovery(
                { recoveryAction, requiredTier },
                { openSettings, openUpgrade: handleOpenUpgradeDialog, openSupport },
              ),
          }),
    };
  }, [accountUsageBlock, handleOpenUpgradeDialog, openSettings, openSupport, subscription?.tier]);

  const {
    usage: managedUsageSummary,
    error: managedUsageError,
    refresh: refreshManagedUsageSummary,
  } = useManagedUsageSummary();
  const managedUsageRead = managedUsageSummary !== null || Boolean(managedUsageError);
  const usageLimitsBindModel =
    localModelSelection === null &&
    !freeQuotaSelection(activeModelId) &&
    activeModelId !== freeModelPromotion?.modelId;
  useFreeLimitHydration(managedUsageSummary, {
    enabled: isWebsiteFreeTrial && usageLimitsBindModel,
  });
  /*
   * The one limit worth warning about, named in prose above the composer, so
   * the first signal a user gets is not a refused message mid-task.
   * `selectUsageWarning` picks the BINDING
   * bucket rather than the worst percentage with no name attached, which is
   * what `getWorstUsagePercent` (used by the sidebar widget) has to discard.
   */
  const promotedModelActive =
    freeModelPromotion !== null && activeModelId === freeModelPromotion.modelId;
  const usageWarning = useMemo(
    () =>
      promotedModelActive
        ? null
        : selectUsageWarning(readManagedUsageBuckets(managedUsageSummary), Date.now(), {
            planTier: managedUsageSummary?.plan_tier ?? null,
            extraUsageCredits: extraUsageCreditsOf(managedUsageSummary),
          }),
    [managedUsageSummary, promotedModelActive],
  );
  const usageWarningDismissals = useUsageWarningDismissals(userId);
  const liveUsageWarning =
    composerUsageBlock || (usageWarning && usageWarningDismissals.isDismissed(usageWarning))
      ? null
      : usageWarning;
  const usageBannerUpgradeLabel = isFreeBillingPlanTier(managedUsageSummary?.plan_tier)
    ? 'Upgrade'
    : undefined;
  const renderUsageBanner = useCallback(
    (attached: boolean) => (
      <UsageWarningBanner
        warning={liveUsageWarning}
        attached={attached}
        {...(usageBannerUpgradeLabel ? { upgradeLabel: usageBannerUpgradeLabel } : {})}
        onUpgrade={() => handleOpenUpgradeDialog()}
        onDismiss={() => {
          if (liveUsageWarning) {
            usageWarningDismissals.dismiss(
              liveUsageWarning,
              readManagedUsageBuckets(managedUsageSummary),
            );
          }
        }}
      />
    ),
    [
      handleOpenUpgradeDialog,
      liveUsageWarning,
      managedUsageSummary,
      usageBannerUpgradeLabel,
      usageWarningDismissals,
    ],
  );
  const usageLine = useMemo(() => renderUsageBanner(false), [renderUsageBanner]);
  const [modelSubstitution, setModelSubstitution] = useState<ModelSubstitution | null>(null);
  const managedBudget = useMemo(() => {
    const worst = getWorstUsageWindow(managedUsageSummary);
    return worst
      ? { percent: worst.percentUsed, ...describeUsageWindow(worst) }
      : { percent: 0, bucket: undefined, windowLabel: undefined, resetLabel: null };
  }, [managedUsageSummary]);

  const messages = useChatStore((s) => s.messages);
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const pendingTemporaryChat = useChatStore((s) => s.pendingTemporaryChat);
  const temporaryChatPersonalized = useChatStore((s) => s.temporaryChatPersonalized);
  const setTemporaryChatPersonalized = useChatStore((s) => s.setTemporaryChatPersonalized);
  const newChatsTemporary = useSettingsStore((s) => s.newChatsTemporary);
  const addMessage = useChatStore((s) => s.addMessage);
  const updateMessage = useChatStore((s) => s.updateMessage);
  const deleteMessage = useChatStore((s) => s.deleteMessage);
  const deleteMessageSubtree = useChatStore((s) => s.deleteMessageSubtree);
  const setActiveLeaf = useChatStore((s) => s.setActiveLeaf);
  const revealMessage = useChatStore((s) => s.revealMessage);
  const chatError = useChatStore((s) => s.error);
  const setChatError = useChatStore((s) => s.setError);
  const setResearchState = useChatStore((s) => s.setResearchState);

  /**
   * SendPreview presentation · outbound-route disclosure rendered as a compact
   * control below the composer. It stays visible before send without occupying
   * a banner row, and expands on demand to show the real active tool list.
   */
  const composerToggles = useChatStore(
    (s) =>
      s.composerTogglesByConversation[displayedConversationId ?? PENDING_CONVERSATION_KEY] ??
      DEFAULT_COMPOSER_TOGGLES,
  );
  const workModeByConversation = useChatStore((s) => s.workModeByConversation);
  const isAgiWorkConversation = useChatStore(selectIsAgiWorkConversation(displayedConversationId));
  const globalThinkingEnabled = useThinkingStore((s) => s.enabled);
  const globalThinkingEffort = useThinkingStore((s) => s.effort) ?? undefined;
  const conversationThinking = useThinkingStore(
    (s) => s.byConversation?.[displayedConversationId ?? PENDING_CONVERSATION_KEY],
  );
  const thinkingEnabled = resolveThinkingSendPolicy({
    modelId: activeModelId,
    requestedThinking: promotedModelActive
      ? false
      : resolveRequestedThinking(
          activeModelId,
          conversationThinking?.enabled ?? globalThinkingEnabled,
          conversationThinking?.effort ?? globalThinkingEffort,
        ),
    requestedEffort: promotedModelActive
      ? undefined
      : (conversationThinking?.effort ?? globalThinkingEffort),
  }).thinkingEnabled;
  const sendPreviewToolNames = useMemo(() => {
    const names: string[] = [];
    if (composerToggles?.webSearchEnabled) names.push('Web search');
    if (composerToggles?.researchEnabled) names.push('Deep Research');
    if (composerToggles?.codeExecutionEnabled) names.push('Run code');
    if (composerToggles?.officeCreationEnabled) {
      names.push(
        composerToggles.officeOutputFormat
          ? CHAT_OUTPUT_FORMAT_LABEL[composerToggles.officeOutputFormat]
          : 'Office files',
      );
    }
    if (thinkingEnabled) names.push('Extended thinking');
    if (composerToggles?.selectedSkillName)
      names.push(`Skill: ${composerToggles.selectedSkillName}`);
    return names;
  }, [composerToggles, thinkingEnabled]);
  const sendPreviewPresentation = useMemo<SendPreviewPresentation>(() => {
    const providerMode: ProviderMode = 'ManagedGateway';
    return summarizeSendPreview({
      providerMode,
      modelLabel: selectedModel?.name ?? undefined,
      modelId: activeModelId,
      toolNames: sendPreviewToolNames,
      destinationHost: 'Cloud',
    });
  }, [activeModelId, selectedModel, sendPreviewToolNames]);

  // Conversation CRUD
  const {
    conversations,
    // Conversation-CRUD progress, separate from the store's turn-scoped
    // `isLoading` (which gates the composer and Stop button), so opening a
    // conversation does not flash the empty-chat greeting before its
    // transcript arrives.
    isLoading: isConversationLoading,
    listError: conversationListError,
    hasMoreConversations,
    isLoadingMoreConversations,
    loadMoreConversations,
    fetchConversations,
    getConversationLoadError,
    createConversation,
    loadConversation: readConversation,
    refreshOpenConversation: rereadConversation,
    deleteConversation,
    updateConversation,
    setActiveConversation,
  } = useConversations();
  // The words of a message an earlier load of this page sent and the server never got. Asked
  // for once the chat is read, because the server can hold it although the reply was lost.
  const returnUnsentWords = useCallback((conversationId: string | null) => {
    const state = useChatStore.getState();
    // A read another one overtook has not said yet which messages the server holds.
    const isRead =
      conversationId === null ||
      (state.activeConversationId === conversationId &&
        state.messagesByConversation[conversationId] !== undefined);
    if (!isRead) return;
    const words = takeUnsentQuestions(conversationId, isMessageHeld).join('\n\n');
    if (!words) return;
    parkUnsentDraft(conversationId, words);
  }, []);
  const loadConversation = useCallback(
    async (id: string) => {
      const read = await readConversation(id);
      if (read) returnUnsentWords(id);
      return read;
    },
    [readConversation, returnUnsentWords],
  );
  const rereadsRef = useRef(0);
  const refreshOpenConversation = useCallback(
    async (...[id, ...rest]: Parameters<typeof rereadConversation>) => {
      const reread = (rereadsRef.current += 1);
      const read = await rereadConversation(id, ...rest);
      if (read) returnUnsentWords(id);
      // One that a later read overtook brought nothing; the later one says so when it is done.
      if (reread === rereadsRef.current) announceTranscriptReread(id);
      return read;
    },
    [rereadConversation, returnUnsentWords],
  );
  useEffect(() => preloadTranscriptMarkdownWhenIdle(), []);
  useEffect(() => {
    if (authLoaded && !displayedConversationId) returnUnsentWords(null);
  }, [authLoaded, displayedConversationId, returnUnsentWords, userId]);
  const draftConflict = useConversationDraftSync();
  const adoptPendingChatToggles = useChatStore((s) => s.adoptPendingComposerToggles);
  const adoptPendingComposerToggles = useCallback(
    (conversationId: string) => {
      adoptPendingChatToggles(conversationId);
      useStyleStore.getState().adoptSelection(PENDING_CONVERSATION_KEY, conversationId);
      useThinkingStore
        .getState()
        .adoptConversationPreference(PENDING_CONVERSATION_KEY, conversationId);
    },
    [adoptPendingChatToggles],
  );
  const parkBlockedSend = useChatStore((s) => s.parkBlockedSend);
  const {
    groupsByMessageId: branchGroupsByMessageId,
    branchingMessageId,
    createBranch,
    switchBranch,
  } = useConversationBranches(displayedConversationId);

  // A pending edit rollback is valid only for the conversation it began in and
  // only until the next send. Switching conversations abandons it (the messages
  // are never deleted), preventing a stale rollback from truncating the wrong
  // conversation on a later send.
  useEffect(() => {
    pendingEditRollbackRef.current = null;
  }, [displayedConversationId]);

  // Reconcile a stale active conversation with the empty/new-chat view. Navigating
  // back to `/chat` home via a route change (logo click, browser back) does NOT run
  // `handleNewChat`, so the store can still mark a prior conversation active with its
  // completed assistant turns in `messages` while the greeting shows. `ComposerFooter`
  // reads that raw store to gate the "Switch model mid-conversation?" cache warning, so
  // the dialog wrongly fires on the empty homepage (DEMO-BLOCKER). Clear the store when
  // the view is genuinely empty and no send/stream is in flight (see
  // `isStaleActiveConversation` for the race-safe guard).
  useEffect(() => {
    if (
      isStaleActiveConversation({
        displayedConversationId,
        activeConversationId,
        isStreaming,
        isLoading,
        isSending: activeSendCountRef.current > 0,
      })
    ) {
      setActiveConversation(null);
    }
  }, [
    displayedConversationId,
    activeConversationId,
    isStreaming,
    isLoading,
    setActiveConversation,
  ]);

  const displayedMessages = useMemo(
    () =>
      displayedConversationId && activeConversationId === displayedConversationId ? messages : [],
    [activeConversationId, displayedConversationId, messages],
  );
  const displayedConversation = useMemo(
    () =>
      displayedConversationId
        ? (conversations.find((c) => c.id === displayedConversationId) ?? null)
        : null,
    [conversations, displayedConversationId],
  );
  const conversationProjectId = displayedConversation?.projectId ?? null;
  useLocalPersonalContextPrefetch(displayedConversation ? conversationProjectId : activeProjectId);
  const conversationProject = useProjectStore((state) =>
    conversationProjectId
      ? (state.projects.find((project) => project.id === conversationProjectId) ?? null)
      : null,
  );

  const variantsEnabled = useMessageVariantsEnabled();
  const persistActiveLeaf = useCallback(
    async (conversationId: string, activeLeafMessageId: string | null): Promise<void> => {
      const authToken = await getToken();
      if (!authToken) return;
      try {
        await putActiveLeafMessageId({ conversationId, activeLeafMessageId, authToken });
      } catch {
        // The selection is local and already correct; only its durability is
        // lost, and the next selection or a fresh answer writes it again.
      }
    },
    [getToken],
  );
  const activeLeafId = useChatStore(selectActiveLeafId(displayedConversationId));
  const allConversationRows = useChatStore(selectConversationAllRows(displayedConversationId));
  const unsettledCouncils = useUnsettledCouncils(allConversationRows);
  useStreamStallReport({
    streaming: isStreaming,
    rows: allConversationRows,
    turnKey: displayedConversationId,
  });
  const variantInfoRef = useRef<VariantInfoByMessageId>(EMPTY_VARIANT_INFO);
  const variantInfoByMessageId = useMemo(() => {
    const next = variantsEnabled
      ? variantInfoByMessage(allConversationRows, activeLeafId)
      : EMPTY_VARIANT_INFO;
    if (sameVariantInfoMap(variantInfoRef.current, next)) return variantInfoRef.current;
    variantInfoRef.current = next;
    return next;
  }, [allConversationRows, activeLeafId, variantsEnabled]);

  /**
   * The sibling the reader last paged to, so the list can anchor on it rather
   * than jumping to the bottom. Cleared when the conversation changes, or a
   * stale id would anchor the next transcript on a message from this one.
   */
  const [variantAnchorMessageId, setVariantAnchorMessageId] = useState<string | null>(null);
  useEffect(() => setVariantAnchorMessageId(null), [displayedConversationId]);

  const handleSelectVariant = useCallback(
    (messageId: string) => {
      const conversationId = displayedConversationId;
      if (!conversationId || isStreaming) return;
      const rows = selectConversationAllRows(conversationId)(useChatStore.getState());
      if (!rows.some((row) => row.id === messageId)) return;
      // Selecting a sibling selects the whole tail it produced, so an earlier
      // question's other answer brings back the exchange that followed it.
      const leafId = resolveLeafForSibling(rows, messageId);
      setActiveLeaf(conversationId, leafId);
      setVariantAnchorMessageId(messageId);
      // The reported failure and its Retry belong to the version being left.
      setChatError(null, conversationId);
      // Fire-and-forget: the selection is already on screen, and the durable
      // write only decides which variant the next device to open this chat sees.
      void persistActiveLeaf(conversationId, leafId);
    },
    [displayedConversationId, isStreaming, persistActiveLeaf, setActiveLeaf, setChatError],
  );
  const displayedConversationIdRef = useRef(displayedConversationId);
  displayedConversationIdRef.current = displayedConversationId;
  const hydratedConversationModelRef = useRef<string | null>(null);

  // A saved conversation owns its model. Restore that validated value when a
  // chat is opened instead of silently continuing with whichever global
  // default happened to be selected in the previous chat. The identity key
  // prevents the Free-tier correction effect from fighting this on every
  // render after a downgrade, and keeps a refresh that carries a model another
  // tab picked from rewriting this tab's composer.
  const routingResetForRef = useRef<string | null>(null);
  useEffect(() => {
    const persistedModel = displayedConversation?.model;
    if (!displayedConversationId) {
      // Leaving a chat for New chat: coming back to it must hydrate it again.
      hydratedConversationModelRef.current = null;
      routingResetForRef.current = null;
    }
    if (!displayedConversationId || !persistedModel) {
      setModelSubstitution(null);
      // A chat saved with no model (synced, scheduled or an agent thread) runs on
      // Auto. Wait while it is still loading or this page's own send is creating it.
      if (
        displayedConversationId &&
        displayedConversation &&
        !sendingConversationsRef.current.has(displayedConversationId) &&
        routingResetForRef.current !== displayedConversationId
      ) {
        routingResetForRef.current = displayedConversationId;
        selectWithoutPicking(() => useModelStore.getState().setRoutingProfile('auto'));
      }
      return;
    }
    // Keyed on the known plan too, so a chat's model replaced while the plan
    // still read Free is put back once the real plan arrives.
    const hydrationKey = `${displayedConversationId}:${knownPlanTier ?? ''}`;
    if (hydratedConversationModelRef.current === hydrationKey) return;
    hydratedConversationModelRef.current = hydrationKey;
    // The routing choice is saved with the chat as its model (Best is
    // auto-premium, Fast auto-economy); plain Auto and any named model run on
    // Auto. Restoring it is not a choice the person makes now.
    const chatChoice = routingProfileChoiceForAlias(persistedModel) ?? 'auto';
    selectWithoutPicking(() => {
      setSelectedModelId(resolveSelectableModelId(persistedModel));
      useModelStore.getState().setRoutingProfile(chatChoice);
    });
    setModelSubstitution(describeModelSubstitution(persistedModel, subscriptionTier));
  }, [
    displayedConversation,
    displayedConversation?.model,
    displayedConversationId,
    knownPlanTier,
    setSelectedModelId,
    subscriptionTier,
  ]);

  const projectDefaultModelAppliedRef = useRef<string | null>(null);
  const activeProjectDefaultModelId = activeProjectId
    ? (storeProjects.find((project) => project.id === activeProjectId)?.defaultModelId ?? null)
    : null;
  useNewChatDefaultModel(displayedConversationId ?? null, {
    projectOwnsModel:
      activeProjectDefaultModelId !== null && isSelectableModelId(activeProjectDefaultModelId),
  });
  const planReplacedModel = usePlanReplacedModelNotice(
    displayedConversationId ?? null,
    displayedConversation?.model,
    localModelSelection !== null,
  );
  useEffect(() => {
    if (displayedConversationId) {
      projectDefaultModelAppliedRef.current = null;
      return;
    }
    if (!activeProjectId || !activeProjectDefaultModelId) return;
    const key = `${activeProjectId}:${activeProjectDefaultModelId}`;
    if (projectDefaultModelAppliedRef.current === key) return;
    projectDefaultModelAppliedRef.current = key;
    if (isSelectableModelId(activeProjectDefaultModelId)) {
      selectWithoutPicking(() =>
        setSelectedModelId(resolveSelectableModelId(activeProjectDefaultModelId)),
      );
    }
  }, [activeProjectDefaultModelId, activeProjectId, displayedConversationId, setSelectedModelId]);

  useProjectChatDefaults({
    projectId: activeProjectId,
    chatDefaults: activeProjectId
      ? storeProjects.find((project) => project.id === activeProjectId)?.chatDefaults
      : null,
    conversationId: displayedConversationId ?? null,
  });

  const handleConversationModelChange = useCallback(
    async (nextModelId: string): Promise<boolean> => {
      const modelId = resolveSelectableModelId(nextModelId);
      // A tier alias is saved as it is: it is how a chat keeps its routing choice.
      const savedModelId = isAutoModeModelId(nextModelId) ? nextModelId : modelId;
      const targetConversationId = displayedConversationId;
      if (!targetConversationId) {
        setSelectedModelId(modelId);
        setModelSubstitution(null);
        return true;
      }

      if (displayedConversation?.model !== savedModelId) {
        // A message sent while the save runs must already use the choice. It
        // counts as the person's pick only once it is saved.
        const previous = useModelStore.getState();
        selectWithoutPicking(() => {
          setSelectedModelId(modelId);
          if (isAutoModeModelId(nextModelId)) {
            previous.setRoutingProfile(routingProfileChoiceForAlias(nextModelId) ?? 'auto');
          }
        });
        const applied = useModelStore.getState();
        const saved = await updateConversation(targetConversationId, { model: savedModelId });
        if (!saved) {
          const current = useModelStore.getState();
          if (
            displayedConversationIdRef.current === targetConversationId &&
            current.selectedModelId === applied.selectedModelId &&
            current.routingProfile === applied.routingProfile
          ) {
            selectWithoutPicking(() => {
              setSelectedModelId(previous.selectedModelId, previous.selectedRouteId);
              previous.setRoutingProfile(previous.routingProfile);
            });
          }
          return false;
        }
      }
      if (displayedConversationIdRef.current === targetConversationId) {
        setSelectedModelId(modelId);
        setModelSubstitution(null);
      } else {
        // The person moved on while the save ran; the choice is still theirs.
        recordPickedModel(modelId);
      }
      return true;
    },
    [displayedConversation?.model, displayedConversationId, setSelectedModelId, updateConversation],
  );
  const unavailableModelNotice = (
    <UnavailableModelNotice
      substitution={modelSubstitution ?? planReplacedModel.notice}
      onUseSuccessor={(modelId) => void handleConversationModelChange(modelId)}
      onDismiss={() => {
        setModelSubstitution(null);
        planReplacedModel.dismiss();
      }}
    />
  );
  const setAccountUsageBlock = useChatStore((s) => s.setAccountUsageBlock);
  const usageBlockCatalogue = useModelCatalogue(accountUsageBlock !== null);
  const usageBlockAlternative = useMemo(
    () =>
      accountUsageBlock && !blockRecoversOutsideChat(accountUsageBlock)
        ? pickFreePoolModel(usageBlockCatalogue.entries, activeModelId)
        : null,
    [accountUsageBlock, usageBlockCatalogue.entries, activeModelId],
  );
  const composerUsageBlockWithAlternative = useMemo(
    () =>
      composerUsageBlock && usageBlockAlternative
        ? {
            ...composerUsageBlock,
            actionLabel: `Use ${usageBlockAlternative.name}`,
            onRecover: () => {
              void handleConversationModelChange(usageBlockAlternative.id).then((switched) => {
                if (switched) setAccountUsageBlock(null);
              });
            },
          }
        : composerUsageBlock,
    [
      composerUsageBlock,
      usageBlockAlternative,
      handleConversationModelChange,
      setAccountUsageBlock,
    ],
  );
  const cloudUsageBlock =
    localModelSelection === null ? composerUsageBlockWithAlternative : undefined;

  // Public sharing is always a two-step action: the visible Share control opens
  // a disclosure/expiry dialog, and only the dialog's explicit confirmation
  // creates a public snapshot.
  const activeConversationTitle = displayedConversation?.title;
  const temporaryChatActive = displayedConversation
    ? Boolean(displayedConversation.isTemporary)
    : resolveNewChatTemporary(pendingTemporaryChat, newChatsTemporary, activeProjectId);
  useDocumentTitleSync(displayedConversationId, temporaryChatActive);
  const studySession = useConversationStudySession(
    temporaryChatActive ? null : (displayedConversationId ?? null),
  );
  const studyModeIndicator = <StudyModeIndicator {...studySession} />;
  const studyPlaceholder =
    studySession.session && isStudySessionActive(studySession.session)
      ? `Ask about ${studySession.session.topic}, or say where to start`
      : undefined;
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [instructionsDialogOpen, setInstructionsDialogOpen] = useState(false);
  const hasMessages = displayedMessages.length > 0;

  // Notification banner: never on an empty conversation (hasMessages gates
  // it), shown at most once per browser, and only once a turn is either a
  // task type that runs long by nature (Deep Research, a multi-step
  // task, or an image/video generation job) or has been streaming past
  // TimeoutPresets.LONG_RUNNING. Dismissing it, resolving the Notification
  // permission, or simply having shown it once all persist to localStorage
  // so it never reappears in this browser.
  const [showNotifBanner, setShowNotifBanner] = useState(false);
  const notifBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasPendingMediaJob = useMediaStore((state) =>
    state.jobs.some(
      (job) => (job.status === 'pending' || job.status === 'generating') && job.owner.isCurrent(),
    ),
  );
  const isLongRunningTaskType =
    composerToggles?.researchEnabled === true || isAgiWorkConversation || hasPendingMediaJob;
  const isTurnActive = isStreaming || hasPendingMediaJob;

  useEffect(() => {
    if (typeof Notification === 'undefined') return undefined;
    if (readNotifBannerResolved()) return undefined;
    if (Notification.permission !== 'default') return undefined;

    if (!hasMessages || !isTurnActive) {
      if (notifBannerTimerRef.current) {
        clearTimeout(notifBannerTimerRef.current);
        notifBannerTimerRef.current = null;
      }
      setShowNotifBanner(false);
      return undefined;
    }

    if (isLongRunningTaskType) {
      setShowNotifBanner(true);
    } else if (!notifBannerTimerRef.current) {
      notifBannerTimerRef.current = setTimeout(() => {
        setShowNotifBanner(true);
      }, TimeoutPresets.LONG_RUNNING);
    }

    return () => {
      if (notifBannerTimerRef.current) {
        clearTimeout(notifBannerTimerRef.current);
        notifBannerTimerRef.current = null;
      }
    };
  }, [hasMessages, isTurnActive, isLongRunningTaskType]);

  useEffect(() => {
    if (showNotifBanner) markNotifBannerResolved();
  }, [showNotifBanner]);

  const handleRequestNotifPermission = useCallback(async () => {
    if (typeof Notification === 'undefined') return;
    markNotifBannerResolved();
    setShowNotifBanner(false);
    await Notification.requestPermission();
  }, []);

  const handleDismissNotifBanner = useCallback(() => {
    markNotifBannerResolved();
    setShowNotifBanner(false);
  }, []);

  const showsInlinePaywall = useMemo(
    () =>
      displayedMessages.some(
        (message) => (message.metadata as { paywall?: unknown } | undefined)?.paywall != null,
      ),
    [displayedMessages],
  );

  const wasStreamingRef = useRef(false);
  const browserReplyReady = useBrowserReplyReadyPreference();

  const wasStreamingForUsageRef = useRef(false);
  useEffect(() => {
    const turnJustFinished = wasStreamingForUsageRef.current && !isStreaming;
    wasStreamingForUsageRef.current = isStreaming;
    if (turnJustFinished) void refreshManagedUsageSummary();
  }, [isStreaming, refreshManagedUsageSummary]);

  useEffect(() => {
    const justFinished = wasStreamingRef.current && !isStreaming;
    wasStreamingRef.current = isStreaming;
    if (!justFinished) return;
    if (typeof document === 'undefined' || typeof Notification === 'undefined') return;
    // Matches the Settings copy: "Shown as desktop popups when the AGI tab
    // is in the background." Don't interrupt an active, focused session.
    if (document.visibilityState !== 'hidden') return;
    if (Notification.permission !== 'granted') return;
    if (!browserReplyReady) return;
    if (chatError) return; // a failed turn isn't a "reply ready"

    const lastAssistant = [...displayedMessages].reverse().find((m) => m.role === 'assistant');
    if (!lastAssistant?.content) return;

    showReplyReadyNotification({
      tag: lastAssistant.id,
      body:
        lastAssistant.content.trim().slice(0, 140) ||
        displayedConversation?.title ||
        'Your response is ready.',
    });
  }, [isStreaming, displayedMessages, chatError, displayedConversation, browserReplyReady]);

  useEffect(() => {
    if (!authLoaded || !activeConversationId) return;
    const reread = (event: Event) => {
      const detail = (event as CustomEvent<InFlightTurnSettledDetail>).detail;
      if (detail?.conversationId !== activeConversationId) return;
      void refreshOpenConversation(activeConversationId);
    };
    window.addEventListener(IN_FLIGHT_TURN_SETTLED_EVENT, reread);
    return () => window.removeEventListener(IN_FLIGHT_TURN_SETTLED_EVENT, reread);
  }, [activeConversationId, authLoaded, refreshOpenConversation]);

  useEffect(() => {
    if (!authLoaded || !activeConversationId) return;
    let lastRefreshAt = 0;
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastRefreshAt < OPEN_CONVERSATION_REFRESH_MIN_GAP_MS) return;
      lastRefreshAt = now;
      void refreshOpenConversation(activeConversationId);
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [activeConversationId, authLoaded, refreshOpenConversation]);

  useEffect(() => {
    if (!urlConversationId) {
      openedConversationRefreshRef.current = null;
      return;
    }
    if (!authLoaded || urlConversationId !== activeConversationId) return;
    if (openedConversationRefreshRef.current === urlConversationId) return;
    openedConversationRefreshRef.current = urlConversationId;
    void refreshOpenConversation(urlConversationId);
  }, [activeConversationId, authLoaded, refreshOpenConversation, urlConversationId]);

  const handleScheduleTurn = useCallback(
    (prompt: string) => router.push(scheduleFromPromptHref(prompt)),
    [router],
  );

  // On mount: if URL has a conversation ID, load it. Otherwise keep /chat as
  // the empty new-chat surface and create persistence only when the user sends.
  const routeInitializedRef = useRef(false);
  const openedConversationRefreshRef = useRef<string | null>(null);
  // Clearing the active chat renders before the failure below reaches state; without this the
  // effect would read that render as a chat still to be loaded and ask again.
  const failedConversationLoadRef = useRef<string | null>(null);
  const retryConversationLoad = useCallback(() => {
    failedConversationLoadRef.current = null;
    setConversationLoadFailure(null);
  }, []);
  useEffect(() => retryConversationLoad, [retryConversationLoad, urlConversationId]);
  useEffect(() => {
    if (!authLoaded) return;
    if (routeInitializedRef.current && !urlConversationId) return;
    routeInitializedRef.current = true;
    if (urlConversationId && failedConversationLoadRef.current === urlConversationId) return;

    if (urlConversationId) {
      if (urlConversationId !== activeConversationId) {
        openedConversationRefreshRef.current = urlConversationId;
        const localState = useChatStore.getState();
        const knownLocally =
          localState.streamingConversationIds.includes(urlConversationId) ||
          (localState.messagesByConversation[urlConversationId]?.length ?? 0) > 0;
        if (knownLocally) {
          setActiveConversation(urlConversationId);
          void refreshOpenConversation(urlConversationId);
        } else {
          void loadConversation(urlConversationId).then((ok) => {
            // A failure can arrive after the person has gone on to another chat.
            if (!ok && openedConversationRefreshRef.current === urlConversationId) {
              const message =
                getConversationLoadError() ||
                "Couldn't load this conversation. Check your connection and try again.";
              if (message !== CONVERSATION_NOT_FOUND_MESSAGE) {
                failedConversationLoadRef.current = urlConversationId;
                setConversationLoadFailure({ conversationId: urlConversationId, message });
              }
              setBareChatSessionId(null);
              setActiveConversation(null);
              if (message !== CONVERSATION_NOT_FOUND_MESSAGE) return;
              router.replace(surfaceRootHref);
              toast.error(message, conversationUnavailableToastOptions(urlConversationId));
            }
          });
        }
      }
    } else if (activeConversationId) {
      setBareChatSessionId(null);
      setActiveConversation(null);
    }
  }, [
    activeConversationId,
    authLoaded,
    conversationLoadFailure,
    getConversationLoadError,
    loadConversation,
    refreshOpenConversation,
    router,
    setActiveConversation,
    surfaceRootHref,
    urlConversationId,
  ]);

  useEffect(() => {
    if (!urlConversationId || activeConversationId !== urlConversationId) return;
    toast.dismiss(`conversation-unavailable-${urlConversationId}`);
  }, [activeConversationId, urlConversationId]);

  /**
   * Shows a new chat under an id of this page until the server has saved it, and answers whether
   * it is temporary. Opening a chat uses the choice up, so it is put back here: the chat is created
   * with it, and it still holds when the server refuses the chat and its words come back.
   */
  const showUnsavedConversation = useCallback(
    (placeholderId: string, projectId: string | null | undefined): boolean => {
      const chosen = useChatStore.getState().pendingTemporaryChat;
      const temporary = resolveNewChatTemporary(
        chosen,
        useSettingsStore.getState().newChatsTemporary,
        projectId,
      );
      setActiveConversation(placeholderId);
      useChatStore
        .getState()
        .setPendingTemporaryChat(temporaryChatAllowedIn(projectId) ? temporary : chosen);
      return temporary;
    },
    [setActiveConversation],
  );

  const sendContent = useCallback(
    async (
      content: string,
      options: {
        conversationId?: string;
        session?: IdentitySessionSnapshot;
        attachments?: File[];
        meta?: SendMeta;
        userMessageId?: string;
        assistantMessageId?: string;
        /** Fires before provider egress once the exact user turn is durable. */
        onTurnCommitted?: () => void;
        attachmentUploadAttemptId?: string;
      } = {},
    ): Promise<boolean> => {
      // Double-submit guard (Finding 7): bails out synchronously if a send is
      // already in flight FOR THIS CONVERSATION -- see sendingConversationsRef's
      // doc comment above for why this check, positioned before any `await`, is
      // what actually closes the reentrancy window (a rapid double Enter/click
      // otherwise fires two concurrent turns since ChatComposerNew's
      // isLoading-based guard alone has a render-latency gap).
      //
      // The key is the conversation being sent to, so a send in
      // a DIFFERENT chat is never silently swallowed. A brand-new chat has no id
      // yet, so pre-create sends share one key -- which is exactly right: two
      // rapid submits on the empty surface must not create two conversations.
      const session = options.session ?? captureSessionSnapshot();
      if (localModelSelection === null && (!session || !session.isCurrent())) return false;
      const generation = sendPageGenerationRef.current;
      const pagePath = sendPagePathRef.current;
      const sendPagePaths = new Set([pagePath]);
      const shouldActivate = () =>
        sendPageGenerationRef.current === generation && sendPagePaths.has(sendPagePathRef.current);
      let handedOff = false;
      const authority =
        localModelSelection !== null
          ? undefined
          : createRequestAuthority(session!, () => handedOff || shouldActivate());
      authority?.assertCurrent();
      lastSendGuardBlockedRef.current = false;
      const sendGuardKey =
        options.conversationId || urlConversationId || bareChatSessionId || NEW_CHAT_SEND_GUARD_KEY;
      const sendFingerprint = buildSendFingerprint(content, options.attachments);
      const sendProjectId =
        options.meta?.projectId !== undefined ? options.meta.projectId : activeProjectId;
      const localModelTurn = localModelSelection !== null;
      const requestedConversationId =
        options.conversationId || urlConversationId || bareChatSessionId || null;
      const unsavedPlaceholderId =
        requestedConversationId && !savedConversationIdOf(requestedConversationId)
          ? requestedConversationId
          : null;
      const startsConversation = !requestedConversationId || unsavedPlaceholderId !== null;
      if (localModelTurn && startsConversation && !temporaryChatAllowedIn(sendProjectId)) {
        parkUnsentDraft(null, content);
        toast.error(LOCAL_MODEL_PROJECT_REFUSAL);
        return false;
      }
      const temporaryIntent =
        localModelTurn ||
        resolveNewChatTemporary(
          useChatStore.getState().pendingTemporaryChat,
          useSettingsStore.getState().newChatsTemporary,
          sendProjectId,
        );
      if (sendingConversationsRef.current.has(sendGuardKey)) {
        // The in-flight call owns this exact content, so the composer must not
        // take it back: this is a suppressed duplicate, not a lost message.
        if (inFlightSendFingerprintsRef.current.get(sendGuardKey) === sendFingerprint) return true;
        // A DIFFERENT payload landed on a key a still-unsettled send already
        // claimed, most often: attach a file, press Enter, then type and send
        // again before the upload finishes. Park it in the store under its own
        // fingerprint right now. Handing it to the composer through a prop
        // instead, whether immediately or once the winning call released this
        // key, put the restore on the wrong side of two things that destroy
        // it: `ensureConversationId` RENAMES the placeholder conversation, and
        // the empty-state composer and the in-conversation one are separate
        // positions in this page's tree, so the first painted turn unmounts
        // the instance the restore was aimed at. A slot keyed by the send
        // rather than by any conversation survives both, and whichever
        // composer is on screen reads it on its next mount.
        const blockedConversation = useChatStore
          .getState()
          .conversations.find((conversation) => conversation.id === sendGuardKey);
        parkBlockedSend(
          sendFingerprint,
          content,
          blockedConversation ? blockedConversation.isTemporary === true : temporaryIntent,
        );
        const returned = options.attachments?.length
          ? keepCopiesAsRows(
              options.attachments,
              options.conversationId || urlConversationId || bareChatSessionId || null,
            )
          : [];
        if (returned.length > 0) setRestoredAttachments(returned);
        toast.error(BLOCKED_SEND_TOAST);
        lastSendGuardBlockedRef.current = true;
        return false;
      }
      if (authority) prestreamAuthoritiesRef.current.add(authority);
      sendingConversationsRef.current.add(sendGuardKey);
      inFlightSendFingerprintsRef.current.set(sendGuardKey, sendFingerprint);
      let sendGuardReleased = false;
      const releaseSendGuard = () => {
        if (sendGuardReleased) return;
        sendGuardReleased = true;
        sendingConversationsRef.current.delete(sendGuardKey);
        inFlightSendFingerprintsRef.current.delete(sendGuardKey);
        if (clientConvId) {
          sendingConversationsRef.current.delete(clientConvId);
          inFlightSendFingerprintsRef.current.delete(clientConvId);
        }
      };

      // Hold the send window for the entire flow (claimed BEFORE
      // createConversation, which is the first thing to mutate the store's
      // activeConversationId) so the stale-active reconciler can never null the
      // just-created conversation during the first-message → navigate window.
      // Released exactly once in `finally`.
      const releaseSendWindow = claimSendWindow();
      let targetConversationId =
        options.conversationId || urlConversationId || bareChatSessionId || null;
      let resolvedUserMessageId: string | null = options.userMessageId ?? null;
      let attachmentsUploaded = false;
      const uploadController = new AbortController();
      const uploadAttemptId = options.attachmentUploadAttemptId;
      if (uploadAttemptId) {
        attachmentUploadControllersRef.current.set(uploadAttemptId, uploadController);
      }
      const releaseUploadController = () => {
        const controllers = attachmentUploadControllersRef.current;
        if (!uploadAttemptId || controllers.get(uploadAttemptId) !== uploadController) return;
        controllers.delete(uploadAttemptId);
      };
      // False for a turn the person stopped before it began.
      let keepsWords = true;
      // Nothing reached a model, so the text is the user's again. Parking it on
      // the conversation it was written for is what survives the create →
      // navigate remount that puts a different composer instance on screen.
      // Skipped when the optimistic bubble itself survived (it already carries
      // the content, with its own inline Retry).
      const abandonSend = (): false => {
        if (authority && !authority.isCurrent()) return false;
        const survived =
          resolvedUserMessageId !== null &&
          targetConversationId !== null &&
          (useChatStore.getState().messagesByConversation[targetConversationId] ?? []).some(
            (m) => m.id === resolvedUserMessageId,
          );
        if (!survived && keepsWords) {
          parkUnsentDraft(targetConversationId, content);
          if (
            options.attachments?.length &&
            (attachmentsUploaded || !options.attachmentUploadAttemptId)
          ) {
            const returned = keepCopiesAsRows(
              options.attachments,
              resolvedFreshConvId ?? targetConversationId,
            );
            if (returned.length > 0 && shouldActivate()) setRestoredAttachments(returned);
          }
        }
        return false;
      };
      const returnHeldBackFiles = () => {
        if (!uploadAttemptId) return;
        const held = heldBackFilesRef.current.get(uploadAttemptId);
        heldBackFilesRef.current.delete(uploadAttemptId);
        if (!held || (authority && !authority.isCurrent())) return;
        const returned = keepCopiesAsRows(held, resolvedFreshConvId ?? targetConversationId);
        if (returned.length > 0 && shouldActivate()) setRestoredAttachments(returned);
      };
      let clientConvId: string | null = null;
      let resolvedFreshConvId: string | null = null;
      // The placeholder never became a real conversation: hand the surface
      // back to the empty-chat state instead of stranding it on a dead id,
      // and park the draft where that state reads it from.
      const releaseUnresolvedPlaceholder = () => {
        if (authority && !authority.isCurrent()) return;
        if (!clientConvId || resolvedFreshConvId) return;
        const stillHasMessages =
          (useChatStore.getState().messagesByConversation[clientConvId]?.length ?? 0) > 0;
        if (stillHasMessages) return;
        unsavedPlaceholderIdsRef.current.delete(clientConvId);
        if (!urlConversationId && shouldActivate()) {
          setBareChatSessionId((current) => (current === clientConvId ? null : current));
        }
        targetConversationId = null;
        if (options.attachmentUploadAttemptId) {
          setAttachmentUploadAttempts((current) =>
            current.map((attempt) =>
              attempt.id === options.attachmentUploadAttemptId
                ? { ...attempt, ownerConversationId: null }
                : attempt,
            ),
          );
        }
        const placeholderId = clientConvId;
        changeKeptAttachments((current) =>
          current.map((row) =>
            row.ownerConversationId === placeholderId ? { ...row, ownerConversationId: null } : row,
          ),
        );
      };
      try {
        authority?.assertCurrent();
        const mediaOverride = freeQuotaSelection(options.meta?.modelOverrideId);
        const modelForTurn =
          mediaOverride?.category === 'image' || mediaOverride?.category === 'video'
            ? options.meta!.modelOverrideId!
            : activeModelId;
        const existingConvId = unsavedPlaceholderId ? null : requestedConversationId;
        // No conversation yet: paint the turn under a client-only id right now
        // so the optimistic bubble and the "Preparing" indicator render before
        // the create call (and the /chat/[id] navigation it triggers) even
        // starts. `sendMessage`'s `ensureConversationId` below renames this
        // placeholder to the server id once `createConversation` resolves.
        clientConvId = existingConvId ? null : (unsavedPlaceholderId ?? crypto.randomUUID());
        const convId = existingConvId || clientConvId!;
        if (clientConvId) unsavedPlaceholderIdsRef.current.add(clientConvId);
        resolvedUserMessageId ??= crypto.randomUUID();
        const conversationIsTemporary = existingConvId
          ? useChatStore.getState().conversations.find((c) => c.id === existingConvId)
              ?.isTemporary === true
          : temporaryIntent;
        const memoryCommandReport =
          !conversationIsTemporary && !localModelTurn
            ? runExplicitMemoryCommand(
                content,
                {
                  conversationId: existingConvId || null,
                  projectId: sendProjectId ?? null,
                },
                authority!,
              )
            : null;
        if (clientConvId) {
          // Register the placeholder itself, not just `sendGuardKey` above: the
          // two lines below make `bareChatSessionId` (hence a racing second
          // call's own `sendGuardKey`) resolve to THIS id on its very next
          // render, and without this the collision check above would miss it.
          sendingConversationsRef.current.add(clientConvId);
          inFlightSendFingerprintsRef.current.set(clientConvId, sendFingerprint);
          useThinkingStore
            .getState()
            .adoptConversationPreference(PENDING_CONVERSATION_KEY, clientConvId);
          showUnsavedConversation(clientConvId, sendProjectId);
          if (!urlConversationId) setBareChatSessionId(clientConvId);
        }
        targetConversationId = convId;
        if (options.attachmentUploadAttemptId) {
          setAttachmentUploadAttempts((current) =>
            current.map((attempt) =>
              attempt.id === options.attachmentUploadAttemptId
                ? { ...attempt, ownerConversationId: convId }
                : attempt,
            ),
          );
        }

        const ensureConversationId = clientConvId
          ? async (): Promise<string | null> => {
              const c = await createConversation(
                NEW_CHAT_TITLE,
                savedModelForNewChat(cloudModelId),
                sendProjectId,
                {
                  isTemporary: temporaryIntent,
                  authority,
                  shouldActivate,
                  deferActivation: true,
                },
              );
              authority?.assertCurrent();
              if (!c) return null;
              resolvedFreshConvId = c.id;
              if (clientConvId) unsavedPlaceholderIdsRef.current.delete(clientConvId);
              if (shouldActivate()) {
                // One commit: the messages move to the saved id in the same
                // render that makes it the displayed id, so the transcript never
                // shows an empty or loading state between the two.
                flushSync(() => {
                  useChatStore.getState().renameConversationId(clientConvId ?? c.id, c.id);
                  const provisionalTitle = serverProvisionalTitle(content);
                  if (provisionalTitle) {
                    provisionalTitlesRef.current.set(c.id, provisionalTitle);
                    useChatStore.getState().updateConversation(c.id, { title: provisionalTitle });
                  }
                  if (clientConvId) {
                    useThinkingStore.getState().adoptConversationPreference(clientConvId, c.id);
                  }
                  adoptPendingComposerToggles(c.id);
                  if (!urlConversationId) setBareChatSessionId(c.id);
                });
                // The address changes without a route change, so the page, the
                // transcript and the composer stay the same mounted nodes.
                const savedHref = surfaceConversationHref(c.id);
                sendPagePaths.add(savedHref);
                adoptConversationUrl(savedHref);
              }
              return c.id;
            }
          : undefined;

        const resolvedAttachments = options.attachments?.length
          ? await uploadChatAttachments(
              options.attachments,
              {
                ...(existingConvId ? { conversationId: existingConvId } : {}),
                temporary: temporaryIntent,
                signal: uploadController.signal,
                ...(options.attachmentUploadAttemptId
                  ? {
                      onStatus: (status) =>
                        updateAttachmentUploadStatus(options.attachmentUploadAttemptId!, status),
                    }
                  : {}),
                ...(session
                  ? {
                      onKeptAfterCancel: (kept: readonly KeptAfterCancel[]) =>
                        showKeptAttachments(
                          kept,
                          targetConversationId,
                          createRequestAuthority(session),
                        ),
                    }
                  : {}),
              },
              authority!,
            )
          : undefined;
        authority?.assertCurrent();
        releaseUploadController();
        if (uploadController.signal.aborted) {
          releaseUnresolvedPlaceholder();
          return abandonSend();
        }
        attachmentsUploaded = Boolean(options.attachments?.length);
        const memoryCommand = memoryCommandReport ? await memoryCommandReport : null;
        authority?.assertCurrent();
        if (options.attachmentUploadAttemptId) {
          setAttachmentUploadAttempts((current) =>
            current.filter((attempt) => attempt.id !== options.attachmentUploadAttemptId),
          );
        }

        // A council saves both messages itself and answers outside the chat
        // stream. A start it refuses gives the text and the armed Council back.
        const startCouncil = async (
          { config, limit }: ComposerCouncil,
          replacing?: ReplacingTurn,
        ): Promise<boolean> => {
          const outcome = await startCouncilTurn({
            content,
            config,
            limit: limit ?? null,
            conversationId: convId,
            ...(ensureConversationId ? { ensureConversationId } : {}),
            userMessageId: resolvedUserMessageId!,
            isCurrent: () => !authority || authority.isCurrent(),
            onUnanswered: () => {
              options.onTurnCommitted?.();
              releaseSendGuard();
              releaseSendWindow();
            },
          });
          if (outcome.started) {
            replacing?.onTurnCommitted(false);
            options.onTurnCommitted?.();
            return true;
          }
          if (outcome.stopped) {
            keepsWords = false;
            options.onTurnCommitted?.();
            return false;
          }
          if (resolvedFreshConvId) targetConversationId = resolvedFreshConvId;
          if (authority && !authority.isCurrent()) return false;
          useChatStore
            .getState()
            .setComposerToggles(
              { councilEnabled: true, councilConfig: config },
              resolvedFreshConvId ?? existingConvId,
            );
          if (outcome.mayHaveStarted) {
            const reason =
              outcome.error instanceof CouncilRequestError ? outcome.error.message : '';
            toast.error(
              t(
                'chat:council.composer.unanswered',
                'It is not known whether the council started. Send your message again to ask for the same one.',
              ),
              reason ? { description: reason } : undefined,
            );
            return false;
          }
          toast.error(
            toUserMessage(
              outcome.error,
              t('chat:council.composer.refused', 'The council could not start. Try again.'),
            ),
          );
          return false;
        };

        // A replacement turn names the rows it replaces, and the server removes
        // them in the write that saves the new question, so a reload never
        // shows both. A turn the server does not save is removed by the client
        // once `onTurnCommitted` reports it durable.
        const doSend = (replacing?: ReplacingTurn) => {
          authority?.assertCurrent();
          handedOff = true;
          if (authority) prestreamAuthoritiesRef.current.delete(authority);
          if (options.meta?.council) {
            return startCouncil(options.meta.council, replacing);
          }
          return sendMessage(content, {
            authority,
            model: modelForTurn,
            userMessageId: resolvedUserMessageId ?? undefined,
            assistantMessageId: options.assistantMessageId,
            conversationId: convId,
            ensureConversationId,
            startsTemporaryChat: temporaryIntent,
            ...(replacing ? { replacesMessageIds: replacing.replacesMessageIds } : {}),
            ...(replacing?.userMessageParentId === undefined
              ? {}
              : { userMessageParentId: replacing.userMessageParentId }),
            onTurnCommitted: (replacedOnServer) => {
              if (authority && !authority.isCurrent()) return;
              replacing?.onTurnCommitted(replacedOnServer);
              options.onTurnCommitted?.();
              releaseSendGuard();
            },
            attachments: resolvedAttachments,
            webSearch: options.meta?.webSearchEnabled,
            searchRequested: options.meta?.searchRequested,
            webFetch: options.meta?.webSearchEnabled,
            thinkingEnabled: options.meta?.thinkingEnabled,
            thinkingEffort: options.meta?.thinkingEffort,
            codeExecution: options.meta?.codeExecutionEnabled,
            officeCreation: options.meta?.officeCreationEnabled,
            officeFormat: options.meta?.officeOutputFormat,
            workMode: options.meta?.workMode,
            agiWorkGoal: options.meta?.agiWorkGoal,
            research: options.meta?.researchEnabled,
            styleMode: options.meta?.styleMode,
            styleInstruction: options.meta?.styleInstruction,
            artifactInstruction: options.meta?.artifactInstruction,
            attachmentRefusalNote: options.meta?.attachmentRefusalNote,
            localReference: options.meta?.localReference,
            skillName: options.meta?.skillName,
            mcpContext: options.meta?.mcpContext,
            disabledConnectorIds: options.meta?.disabledConnectorIds,
            connectorToolsEnabled: options.meta?.connectorToolsEnabled,
            memoryEnabled: options.meta?.memoryEnabled,
            routingProfile: effectiveRoutingProfile(
              useModelStore.getState().routingProfile,
              routingPlanOf(useBillingStore.getState()),
            ),
            ...(memoryCommand ? { memoryCommand } : {}),
          });
        };

        const announceDesktopCompletion = () => {
          if (authority && !authority.isCurrent()) return;
          // A new chat's turn ran under the client placeholder, which
          // `ensureConversationId` renamed to the server's id.
          const finishedIn = resolvedFreshConvId ?? convId;
          const state = useChatStore.getState();
          const reply = (state.messagesByConversation[finishedIn] ?? []).at(-1);
          const heading = completionNotificationTitle({
            research: options.meta?.researchEnabled,
            reply,
            conversationTitle: state.conversations.find((c) => c.id === finishedIn)?.title,
            untitled: NEW_CHAT_TITLE,
          });
          if (!heading) return;
          const body =
            reply?.role === 'assistant' ? completionNotificationBody(reply.content) : null;
          void notifyJobComplete({
            title: heading,
            ...(body ? { body } : {}),
            conversationId: finishedIn,
          });
        };

        const pendingEdit = consumePendingEdit(pendingEditRollbackRef.current, convId);
        const replace = sendReplacingMessagesRef.current;
        if (pendingEdit && replace) {
          pendingEditRollbackRef.current = null;
          const committed = await replace(pendingEdit.rollbackIds, doSend);
          if (!committed) {
            releaseUnresolvedPlaceholder();
            return abandonSend();
          }
          announceDesktopCompletion();
          return true;
        }
        if (!(await doSend())) {
          releaseUnresolvedPlaceholder();
          return abandonSend();
        }
        announceDesktopCompletion();
        return true;
      } catch (error) {
        if (authority && !authority.isCurrent()) return false;
        if (uploadController.signal.aborted) {
          releaseUnresolvedPlaceholder();
          return abandonSend();
        }
        const message = toUserMessage(error, 'Could not attach the selected files.');
        if (options.attachmentUploadAttemptId && !attachmentsUploaded) {
          failAttachmentUploadAttempt(options.attachmentUploadAttemptId, message);
        }
        setChatError(message, targetConversationId ?? undefined);
        toast.error(message);
        releaseUnresolvedPlaceholder();
        return abandonSend();
      } finally {
        // Release the guard once the send has fully settled (or bailed). By now
        // `bareChatSessionId`/`urlConversationId` reflect the real conversation,
        // so the reconciler reads a consistent displayed id and never misfires.
        releaseSendGuard();
        releaseSendWindow();
        releaseUploadController();
        returnHeldBackFiles();
        if (authority) prestreamAuthoritiesRef.current.delete(authority);
        if (!handedOff) authority?.retire();
      }
    },
    [
      captureSessionSnapshot,
      urlConversationId,
      surfaceConversationHref,
      bareChatSessionId,
      createConversation,
      showUnsavedConversation,
      adoptPendingComposerToggles,
      parkBlockedSend,
      sendMessage,
      activeModelId,
      cloudModelId,
      localModelSelection,
      activeProjectId,
      setChatError,
      claimSendWindow,
      failAttachmentUploadAttempt,
      updateAttachmentUploadStatus,
      showKeptAttachments,
      keepCopiesAsRows,
      changeKeptAttachments,
      runExplicitMemoryCommand,
      savedConversationIdOf,
      t,
    ],
  );

  // Mirrors what `sendContent` uploads under, so the send takes the copy made
  // on attach. A draft that may not leave this device is never staged.
  const draftStaysOnDevice = useMemo(
    () =>
      localModelSelection !== null ||
      conversationHoldsLocalTurns(displayedMessages) ||
      getConversationProviderMode(displayedConversation, displayedMessages) === 'Local',
    [displayedConversation, displayedMessages, localModelSelection],
  );
  const councilBlockedReason = draftStaysOnDevice
    ? t(
        'chat:council.menu.local',
        'Council runs in the cloud. Choose a cloud model in a new chat to use it.',
      )
    : temporaryChatActive
      ? t('chat:council.menu.temporary', 'Council needs a saved chat. Turn off temporary chat.')
      : null;
  const stagingTemporary = resolveNewChatTemporary(
    pendingTemporaryChat,
    newChatsTemporary,
    activeProjectId,
  );
  const stagingConversationId = savedConversationIdOf(displayedConversationId);
  const resolveAttachmentStaging = useCallback((): ChatAttachmentStageTarget | null => {
    if (draftStaysOnDevice) return null;
    const session = captureSessionSnapshot();
    if (!session?.isCurrent()) return null;
    return {
      context: {
        temporary: stagingTemporary,
        ...(stagingConversationId ? { conversationId: stagingConversationId } : {}),
      },
      authority: createRequestAuthority(session),
    };
  }, [captureSessionSnapshot, draftStaysOnDevice, stagingConversationId, stagingTemporary]);

  const handleRetryAttachmentUpload = useCallback(
    (_index: number) => {
      const attempt = liveAttachmentUploadAttempt;
      if (!attempt || !attempt.statuses.some((status) => status.phase === 'failed')) return;
      setAttachmentUploadAttempts((current) =>
        current.map((candidate) =>
          candidate.id === attempt.id
            ? { ...candidate, statuses: candidate.files.map(() => ({ phase: 'preparing' })) }
            : candidate,
        ),
      );
      setComposerClearSignal((value) => value + 1);
      void sendContent(attempt.content, {
        ...(attempt.ownerConversationId ? { conversationId: attempt.ownerConversationId } : {}),
        attachments: attempt.files,
        meta: attempt.meta,
        attachmentUploadAttemptId: attempt.id,
      });
    },
    [liveAttachmentUploadAttempt, sendContent],
  );

  const handleRemoveAttachmentUpload = useCallback(
    (index: number) => {
      const attempt = liveAttachmentUploadAttempt;
      if (!attempt) {
        const row = displayedKeptAttachments[index];
        if (!row) return;
        changeKeptAttachments((current) => current.filter((entry) => entry.file !== row.file));
        discardKeptCopy(row.file);
        return;
      }
      const inFlight = !attempt.statuses.some((status) => status.phase === 'failed');
      if (inFlight) {
        const controller = attachmentUploadControllersRef.current.get(attempt.id);
        if (!controller) return;
        controller.abort();
      }
      const removed = attempt.files[index];
      if (removed) {
        discardKeptCopy(removed);
        releaseStagedChatAttachment(removed).catch((error: unknown) =>
          toast.error(toUserMessage(error, `Could not delete ${removed.name}.`)),
        );
      }
      const remaining = attempt.files.filter((_, fileIndex) => fileIndex !== index);
      const heldBack = inFlight
        ? remaining.filter((file) => !keptCopiesRef.current.has(file) && mayOutliveCancel(file))
        : [];
      if (heldBack.length > 0) heldBackFilesRef.current.set(attempt.id, heldBack);
      const returned = keepCopiesAsRows(
        remaining.filter((file) => !heldBack.includes(file)),
        attempt.ownerConversationId,
      );
      setAttachmentUploadAttempts((current) =>
        current.filter((candidate) => candidate.id !== attempt.id),
      );
      setRestoredAttachments(returned.length > 0 ? returned : null);
    },
    [
      changeKeptAttachments,
      discardKeptCopy,
      displayedKeptAttachments,
      keepCopiesAsRows,
      liveAttachmentUploadAttempt,
    ],
  );

  // The project-detail composer is itself a Send control, not a prefill
  // shortcut. Only the visit it navigated to may send its handoff, and only
  // after Clerk resolves and the plan request has settled (and, on Free, the
  // model promotion has been read), or once that wait runs out. It is
  // acknowledged when the user row is durable (before provider egress). The
  // ref closes React Strict Mode replay while the claim is in flight; a
  // handoff that is not sent puts the exact text back in the composer instead
  // of losing it.
  const projectHandoffInFlightRef = useRef<string | null>(null);
  const projectHandoffModelRestoredRef = useRef<string | null>(null);
  const projectHandoffWaitRef = useRef<{ id: string; endsAt: number } | null>(null);
  const [projectHandoffWaitEnded, setProjectHandoffWaitEnded] = useState<string | null>(null);
  const projectHandoffPage = useRef<object>({});
  const planRequestFailed = useBillingStore((state) => state.error !== null);
  const planRequestSignedOut = useBillingStore((state) => state.unauthenticated);
  const projectHandoffModelRulesSettled =
    (billingPolicyReady || planRequestFailed) && (!isWebsiteFreeTrial || freeModelPromotionReady);
  useEffect(() => {
    if (!authLoaded || !userId) return undefined;
    try {
      const handoff = readProjectChatHandoff(sessionStorage, urlProjectId, urlProjectHandoffId);
      if (!handoff) return undefined;
      if (projectHandoffInFlightRef.current === handoff.id) return undefined;

      if (handoff.attachmentsUnavailable) {
        acknowledgeProjectChatHandoff(sessionStorage, handoff.id);
        setComposerPrefill(handoff.content);
        toast.error('Reattach the project files, then send again. No model was called.');
        return undefined;
      }

      const sendHere =
        handoff.sendable &&
        !planRequestSignedOut &&
        claimProjectChatHandoff(handoff.id, projectHandoffPage.current);
      if (!sendHere) {
        acknowledgeProjectChatHandoff(sessionStorage, handoff.id);
        setComposerPrefill(handoff.content);
        if (handoff.attachments) setRestoredAttachments(handoff.attachments);
        toast.error(PROJECT_TURN_NOT_STARTED_TOAST);
        return undefined;
      }

      if (!projectHandoffModelRulesSettled && projectHandoffWaitEnded !== handoff.id) {
        const wait =
          projectHandoffWaitRef.current?.id === handoff.id
            ? projectHandoffWaitRef.current
            : { id: handoff.id, endsAt: Date.now() + PROJECT_CHAT_HANDOFF_SETTLE_MS };
        projectHandoffWaitRef.current = wait;
        const waitEnd = setTimeout(
          () => setProjectHandoffWaitEnded(handoff.id),
          Math.max(0, wait.endsAt - Date.now()),
        );
        return () => clearTimeout(waitEnd);
      }

      if (handoff.modelId && isSelectableModelId(handoff.modelId)) {
        const snapshotModelId = resolveSelectableModelId(handoff.modelId);
        projectDefaultModelAppliedRef.current = `${handoff.projectId}:${activeProjectDefaultModelId}`;
        if (
          projectHandoffModelRestoredRef.current !== handoff.id &&
          selectedModelId !== snapshotModelId
        ) {
          projectHandoffModelRestoredRef.current = handoff.id;
          selectWithoutPicking(() => setSelectedModelId(snapshotModelId));
          return undefined;
        }
      }

      projectHandoffInFlightRef.current = handoff.id;
      let committed = false;
      void sendContent(handoff.content, {
        userMessageId: handoff.userMessageId,
        assistantMessageId: handoff.assistantMessageId,
        attachments: handoff.attachments,
        meta: {
          ...handoff.meta,
          projectId: handoff.projectId,
          skillName: handoff.skillId ?? handoff.meta.skillName,
        },
        onTurnCommitted: () => {
          acknowledgeProjectChatHandoff(sessionStorage, handoff.id);
          committed = true;
        },
      }).finally(() => {
        projectHandoffInFlightRef.current = null;
        if (committed) return;
        acknowledgeProjectChatHandoff(sessionStorage, handoff.id);
        setComposerPrefill(handoff.content);
        toast.error(PROJECT_TURN_NOT_STARTED_TOAST);
      });
    } catch {
      // The source handler refuses navigation when storage is unavailable. If
      // it becomes unavailable after navigation, keep the destination usable.
    }
    return undefined;
  }, [
    activeProjectDefaultModelId,
    authLoaded,
    planRequestSignedOut,
    projectHandoffModelRulesSettled,
    projectHandoffWaitEnded,
    selectedModelId,
    sendContent,
    setSelectedModelId,
    urlProjectHandoffId,
    urlProjectId,
    userId,
  ]);

  const { generateImage, followImage, startVideoGeneration, watchVideoGeneration } =
    useMediaGeneration();

  // ---------------------------------------------------------------------------
  // Shared helper: preserve exact catalog-supported ratios. Missing/retired
  // model metadata cannot prove a provider, so the catalog helper omits both
  // and lets the server select the deployment's configured default.
  // ---------------------------------------------------------------------------

  const readMessageMetadata = useCallback(
    (conversationId: string | null, messageId: string): MessageMetadata | undefined => {
      if (!conversationId) return undefined;
      const state = useChatStore.getState();
      const bucket =
        state.messagesByConversation[conversationId] ??
        (state.activeConversationId === conversationId ? state.messages : []);
      return bucket.find((message) => message.id === messageId)?.metadata;
    },
    [],
  );

  // Shared paywall/error helper
  const applyImageError = useCallback(
    // Image generation is a long async turn the user can
    // navigate away from, so the failure must land on the conversation it was
    // started in, not on whatever chat is displayed when it fails.
    (
      msgId: string,
      error: unknown,
      conversationId: string,
    ): { content: string; metadata: MessageMetadata } => {
      const apiError = error instanceof MediaGenerationApiError ? error : null;
      const raw = toUserMessage(error, 'Image generation could not be completed. Try again.');
      const paywall = apiError
        ? resolveMediaPaywallSlot({
            feature: 'image',
            refusal: apiError,
            currentTier: subscriptionTier,
            usage: managedUsageSummary,
          })
        : null;
      const cancelled = apiError?.code === IMAGE_GENERATION_CANCELLED_CODE;
      const previousMetadata = readMessageMetadata(conversationId, msgId);
      const accountWideBlock = paywall !== null && isAccountWideUsageBlock(paywall);
      if (paywall && accountWideBlock) {
        setAccountUsageBlock(paywall);
        void refreshManagedUsageSummary();
      }
      const keepsPicture = accountWideBlock && Boolean(previousMetadata?.imageUrl);
      const storedPaywall = keepsPicture ? null : paywall;
      // A policy refusal is the assistant's answer, not a failed job: it reads as
      // a plain reply with no image card and no Try again, as the leaders show it.
      const refused = apiError?.code === IMAGE_CONTENT_POLICY_CODE;
      const content =
        storedPaywall || keepsPicture
          ? ''
          : cancelled || refused || apiError?.code === IMAGE_JOB_IN_PROGRESS_CODE
            ? raw
            : `Image generation failed: ${raw}`;
      const metadata: MessageMetadata = {
        ...imageGenerationFailureMetadata(previousMetadata, {
          ...(storedPaywall ? { paywall: storedPaywall } : {}),
          ...(apiError?.resetAt ? { retryAt: apiError.resetAt } : {}),
          ...(apiError?.jobId ? { jobId: apiError.jobId } : {}),
        }),
        ...(refused ? { toolType: undefined } : {}),
        errorCode:
          storedPaywall || keepsPicture || cancelled || refused
            ? undefined
            : IMAGE_GENERATION_FAILED_CODE,
      };
      updateMessage(
        msgId,
        {
          isStreaming: false,
          content,
          metadata,
        },
        conversationId,
      );
      return { content, metadata };
    },
    [
      updateMessage,
      readMessageMetadata,
      subscriptionTier,
      managedUsageSummary,
      setAccountUsageBlock,
      refreshManagedUsageSummary,
    ],
  );

  // The request's own message shows the pictures it was made with, stored as a chat message's files
  // are. The message is saved first and again with them, so a slow upload holds nothing up. In a
  // branched chat a second save moves the reader back to that message, so there the answer is saved
  // after it: what this returns waits for the pictures, and gives up on a stalled upload.
  const storeRequestPictures = useCallback(
    (
      files: File[] | undefined,
      message: { id: string; conversationId: string; temporary: boolean },
      authority: RequestAuthority,
      /** Runs after the second save, for a chat in which that moved the reader to the message. */
      onReaderMoved?: () => Promise<void>,
    ): (() => Promise<void>) => {
      if (!files?.length) return async () => undefined;
      const { id, conversationId, temporary } = message;
      const upload = new AbortController();
      const givenUp = new Promise<never>((_resolve, reject) => {
        upload.signal.addEventListener('abort', () => reject(upload.signal.reason), { once: true });
      });
      const requestMessage = () =>
        selectConversationAllRows(conversationId)(useChatStore.getState()).find(
          (row) => row.id === id,
        );
      const stored = (async () => {
        try {
          const attachments = await Promise.race([
            uploadChatAttachments(
              files,
              { conversationId, temporary, signal: upload.signal },
              authority,
            ),
            givenUp,
          ]);
          authority.assertCurrent();
          const request = requestMessage();
          if (!request) return;
          updateMessage(id, { attachments }, conversationId);
          if (temporary) return;
          requireImageMessagePersistence(
            await persistImageGenerationUserMessage({
              conversationId,
              messageId: id,
              content: request.content,
              attachments,
              getAuthToken: mediaPersistenceToken(authority),
              updateMessage: (rowId, updates) => updateMessage(rowId, updates, conversationId),
            }),
          );
          if (selectActiveLeafId(conversationId)(useChatStore.getState())) await onReaderMoved?.();
        } catch (error) {
          if (!authority.isCurrent() || !requestMessage()) return;
          toast.error(REQUEST_PICTURES_NOT_SHOWN_TOAST, {
            description: upload.signal.aborted ? undefined : toUserMessage(error, ''),
          });
        }
      })();
      return async () => {
        if (temporary || !selectActiveLeafId(conversationId)(useChatStore.getState())) return;
        const limit = setTimeout(() => upload.abort(), CHAT_MESSAGE_PERSISTENCE_TIMEOUT_MS);
        await stored;
        clearTimeout(limit);
      };
    },
    [updateMessage],
  );

  /**
   * One new-image transaction for both the initial composer submit and a
   * prompt-save retry. The coordinator owns the durability order; this page
   * action owns transcript state, billing/provider error presentation, and the
   * exact recovery payload shown to the user.
   */
  const executeNewImageGenerationTurn = useCallback(
    async (turn: NewImageGenerationTurn): Promise<void> => {
      const authority = turn.authority;
      authority.assertCurrent();
      let generatedImage: GeneratedImageResult | null = null;
      let savedUserMessageId = turn.userMessageId;
      let requestPicturesStored = async () => undefined as void;
      const updateOwnMessage = (id: string, updates: Partial<Message>) => {
        authority.assertCurrent();
        updateMessage(id, updates, turn.conversationId);
      };
      const getAuthToken = mediaPersistenceToken(authority);
      let pending: PendingImage | null = null;
      const savePendingCard = async (stopped?: AbortSignal) => {
        if (!pending || turn.temporary) return;
        await persistPendingImageCard({
          ...(stopped ? { stopped } : {}),
          conversationId: turn.conversationId,
          messageId: turn.assistantMessageId,
          ...mediaRowParent(turn.conversationId, turn.assistantMessageId),
          model: turn.requestedModel,
          metadata: imagePendingMetadata(
            {
              imageGenPrompt: turn.prompt,
              imageGenAspect: turn.requestedAspect,
              ...(turn.requestedModel ? { imageGenModel: turn.requestedModel } : {}),
            },
            pending,
          ),
          getAuthToken,
        });
      };
      const resultMetadata = (imageUrl: string): MessageMetadata => ({
        toolType: 'image-generation',
        imageUrl,
        imageGenPrompt: turn.prompt,
        imageGenAspect: turn.requestedAspect,
        ...((generatedImage?.model ?? turn.requestedModel)
          ? { imageGenModel: generatedImage?.model ?? turn.requestedModel }
          : {}),
      });

      const outcome = await runDurableImageGenerationTurn({
        mode: 'new',
        temporary: turn.temporary,
        persistPrompt: async () => {
          const saved = requireImageMessagePersistence(
            await persistImageGenerationUserMessage({
              conversationId: turn.conversationId,
              messageId: turn.userMessageId,
              ...mediaRowParent(turn.conversationId, turn.userMessageId),
              content: turn.prompt,
              getAuthToken,
              updateMessage: updateOwnMessage,
            }),
          );
          savedUserMessageId = saved.messageId;
        },
        beforeGenerate: () => {
          authority.assertCurrent();
          // A prompt-recovery notice has reached its commit point. Remove it
          // before the paid request starts; any later transcript failure gets
          // its own result-phase recovery using this same assistant UUID.
          removeImageTranscriptRecovery(turn.assistantMessageId);
          addMediaAnswer(
            {
              id: turn.assistantMessageId,
              role: 'assistant',
              content: '',
              isStreaming: true,
              createdAt: new Date().toISOString(),
              metadata: {
                toolType: 'image-generation',
                imageGenPrompt: turn.prompt,
                imageGenAspect: turn.requestedAspect,
                ...(turn.requestedModel ? { imageGenModel: turn.requestedModel } : {}),
                imageStage: 'sending',
              },
            },
            savedUserMessageId,
            turn.conversationId,
          );
          requestPicturesStored = storeRequestPictures(
            turn.files,
            {
              id: savedUserMessageId,
              conversationId: turn.conversationId,
              temporary: turn.temporary,
            },
            authority,
            savePendingCard,
          );
        },
        generate: async () => {
          generatedImage = await generateImage(turn.prompt, {
            ...turn.imageRequest,
            authority,
            cancelScope: turn.conversationId,
            conversationId: turn.conversationId,
            beforeRequest: async (requestKey, stopped) => {
              pending = {
                requestKey,
                requestedAt: new Date().toISOString(),
                prompt: turn.prompt,
                aspect: turn.requestedAspect,
                ...(turn.requestedModel ? { model: turn.requestedModel } : {}),
              };
              await savePendingCard(stopped);
            },
            onStage: (imageStage) =>
              updateOwnMessage(turn.assistantMessageId, {
                metadata: {
                  toolType: 'image-generation',
                  imageGenPrompt: turn.prompt,
                  imageGenAspect: turn.requestedAspect,
                  ...(turn.requestedModel ? { imageGenModel: turn.requestedModel } : {}),
                  imageStage,
                },
              }),
          });
          return generatedImage.imageUrl;
        },
        onGenerated: (imageUrl) => {
          pending = null;
          updateOwnMessage(turn.assistantMessageId, {
            content: '',
            isStreaming: false,
            metadata: resultMetadata(imageUrl),
          });
          setAccountUsageBlock(null);
          void refreshManagedUsageSummary();
        },
        persistResult: async (imageUrl) => {
          await requestPicturesStored();
          requireImageMessagePersistence(
            await persistImageGenerationAssistantMessage({
              conversationId: turn.conversationId,
              messageId: turn.assistantMessageId,
              ...mediaRowParent(turn.conversationId, turn.assistantMessageId),
              model: generatedImage?.model ?? turn.requestedModel,
              metadata: resultMetadata(imageUrl),
              getAuthToken,
              updateMessage: updateOwnMessage,
            }),
          );
        },
      });

      if (!authority.isCurrent()) return;
      if (outcome.status === 'prompt-persistence-failed') {
        setImageTranscriptRecovery({
          authority,
          phase: 'prompt',
          status: 'failed',
          conversationId: turn.conversationId,
          userMessageId: turn.userMessageId,
          assistantMessageId: turn.assistantMessageId,
          prompt: turn.prompt,
          ...(turn.files ? { files: turn.files } : {}),
          requestedAspect: turn.requestedAspect,
          imageRequest: turn.imageRequest,
          ...(turn.requestedModel ? { requestedModel: turn.requestedModel } : {}),
        });
        return;
      }

      if (outcome.status === 'generation-failed') {
        pending = null;
        const failure = applyImageError(
          turn.assistantMessageId,
          outcome.error,
          turn.conversationId,
        );
        if (!turn.temporary) {
          await requestPicturesStored();
          const persistence = await persistImageGenerationAssistantMessage({
            conversationId: turn.conversationId,
            messageId: turn.assistantMessageId,
            ...mediaRowParent(turn.conversationId, turn.assistantMessageId),
            model: turn.requestedModel,
            metadata: failure.metadata,
            content: failure.content,
            getAuthToken,
            updateMessage: updateOwnMessage,
          });
          if (!authority.isCurrent()) return;
          if (!persistence.ok) {
            setImageTranscriptRecovery({
              authority,
              phase: 'result',
              kind: 'generation-failure',
              status: 'failed',
              conversationId: turn.conversationId,
              assistantMessageId: turn.assistantMessageId,
              ...(failure.metadata.imageGenModel ? { model: failure.metadata.imageGenModel } : {}),
              metadata: failure.metadata,
              ...(failure.content ? { content: failure.content } : {}),
            });
          } else {
            removeImageTranscriptRecovery(turn.assistantMessageId);
          }
        }
        return;
      }

      if (outcome.status === 'result-persistence-failed') {
        const metadata = resultMetadata(outcome.imageUrl);
        setImageTranscriptRecovery({
          authority,
          phase: 'result',
          status: 'failed',
          conversationId: turn.conversationId,
          assistantMessageId: turn.assistantMessageId,
          ...(metadata.imageGenModel ? { model: metadata.imageGenModel } : {}),
          metadata,
        });
        return;
      }

      removeImageTranscriptRecovery(turn.assistantMessageId);
    },
    [
      applyImageError,
      generateImage,
      refreshManagedUsageSummary,
      removeImageTranscriptRecovery,
      setAccountUsageBlock,
      setImageTranscriptRecovery,
      storeRequestPictures,
      updateMessage,
    ],
  );

  /**
   * Moves a chat shown under an id of this page to the id the server saved it with, in one commit
   * and without a route change, so the message box stays the same one with what is typed in it.
   * A reader who has gone on to another chat stays there.
   */
  const adoptSavedConversation = useCallback(
    (placeholderId: string, savedId: string, shouldActivate: () => boolean) => {
      unsavedPlaceholderIdsRef.current.delete(placeholderId);
      const shown =
        shouldActivate() && useChatStore.getState().activeConversationId === placeholderId;
      flushSync(() => {
        useChatStore.getState().renameConversationId(placeholderId, savedId);
        useThinkingStore.getState().adoptConversationPreference(placeholderId, savedId);
        if (!shown) return;
        adoptPendingComposerToggles(savedId);
        if (!urlConversationId) setBareChatSessionId(savedId);
      });
      if (shown) adoptConversationUrl(surfaceConversationHref(savedId));
    },
    [adoptPendingComposerToggles, surfaceConversationHref, urlConversationId],
  );

  /** Whether the page still stands where it stood when this was called. */
  const captureStillHere = useCallback(() => {
    const generation = sendPageGenerationRef.current;
    const pagePath = sendPagePathRef.current;
    return () =>
      sendPageGenerationRef.current === generation && sendPagePathRef.current === pagePath;
  }, []);

  /**
   * Shows a picture or video request in its chat at once. A new chat gets an id of this page until
   * the server has saved it, as for a text message. `save` answers with the saved id, or null after
   * it has given the words and files back because the chat could not be made.
   */
  const openMediaRequest = useCallback(
    (
      request: Message,
      input: { title: string; files: File[] | undefined; authority: RequestAuthority },
    ): { conversationId: string; save: () => Promise<string | null> } => {
      const { addMessage: add } = useChatStore.getState();
      const savedId = savedConversationIdOf(displayedConversationId);
      if (savedId) {
        add(request, savedId);
        return { conversationId: savedId, save: async () => savedId };
      }
      const placeholderId = displayedConversationId ?? crypto.randomUUID();
      const shouldActivate = captureStillHere();
      unsavedPlaceholderIdsRef.current.add(placeholderId);
      sendingConversationsRef.current.add(placeholderId);
      useThinkingStore
        .getState()
        .adoptConversationPreference(PENDING_CONVERSATION_KEY, placeholderId);
      noteConversationContinues(displayedConversationId ?? null, placeholderId);
      const isTemporary = showUnsavedConversation(placeholderId, activeProjectId);
      if (!urlConversationId) setBareChatSessionId(placeholderId);
      add(request, placeholderId);

      const giveBack = () => {
        const state = useChatStore.getState();
        state.deleteMessage(request.id, placeholderId);
        const holdsMore =
          (useChatStore.getState().messagesByConversation[placeholderId]?.length ?? 0) > 0;
        const ownerId = holdsMore ? placeholderId : null;
        if (!holdsMore) {
          noteConversationContinues(placeholderId, null);
          state.clearDraftContent(placeholderId);
          unsavedPlaceholderIdsRef.current.delete(placeholderId);
          if (!urlConversationId) {
            setBareChatSessionId((current) => (current === placeholderId ? null : current));
          }
        }
        parkUnsentDraft(ownerId, request.content);
        if (input.files?.length) setRestoredAttachments(input.files);
      };
      return {
        conversationId: placeholderId,
        save: async () => {
          try {
            const created = await createConversation(
              input.title,
              savedModelForNewChat(activeModelId),
              activeProjectId,
              { isTemporary, authority: input.authority, shouldActivate, deferActivation: true },
            );
            if (!input.authority.isCurrent()) return null;
            if (!created) {
              giveBack();
              return null;
            }
            adoptSavedConversation(placeholderId, created.id, shouldActivate);
            return created.id;
          } finally {
            sendingConversationsRef.current.delete(placeholderId);
          }
        },
      };
    },
    [
      activeModelId,
      activeProjectId,
      adoptSavedConversation,
      captureStillHere,
      createConversation,
      displayedConversationId,
      savedConversationIdOf,
      showUnsavedConversation,
      urlConversationId,
    ],
  );

  // ---------------------------------------------------------------------------
  // handleGenerateImage – called by composer; injects user + assistant messages
  // ---------------------------------------------------------------------------
  const handleGenerateImage = useCallback(
    (
      prompt: string,
      options: {
        aspectRatio: ImageAspectRatio;
        modelId: string;
        edit?: ImageEditRequest;
        transparentBackground?: boolean;
        files?: File[];
      },
    ): false | void => {
      // Same first-message send guard as sendContent: a lazy-created image
      // conversation has the identical createConversation → bareChatSessionId
      // gap that the stale-active reconciler would otherwise misread and clear.
      //
      // Claim the window with a balanced, idempotent release and take the
      // reentrancy key for this conversation only, so an image generation in
      // one chat does not block sends in every other chat.
      const session = captureSessionSnapshot();
      if (!session) return false;
      const authority = createRequestAuthority(session);
      const imageGuardKey = displayedConversationId || NEW_CHAT_SEND_GUARD_KEY;
      if (sendingConversationsRef.current.has(imageGuardKey)) {
        toast.error(BLOCKED_SEND_TOAST);
        return false;
      }
      sendingConversationsRef.current.add(imageGuardKey);
      const releaseSendWindow = claimSendWindow();
      void (async () => {
        try {
          const imageRequest = resolveImageGenerationRequestOptions(
            options.aspectRatio,
            options.modelId,
            options.edit,
            options.transparentBackground,
          );
          const requestedAspect: ImageAspectRatio = imageRequest.aspectRatio ?? 'auto';
          const requestedModel = imageRequest.model;

          // Every write below names the conversation this generation belongs
          // to, so switching chats mid-generation cannot inject the prompt, the
          // placeholder, or the finished image into a different transcript.
          const userMessageId = crypto.randomUUID();
          const assistantMessageId = crypto.randomUUID();
          const mutationIds = [userMessageId, assistantMessageId];
          if (!tryAcquireImageTranscriptMutation(mutationIds)) {
            toast.error('This image turn is already being updated. Try again in a moment.');
            return;
          }
          try {
            const convId = await openMediaRequest(
              {
                id: userMessageId,
                role: 'user',
                content: prompt,
                createdAt: new Date().toISOString(),
              },
              { title: IMAGE_GENERATION_TITLE, files: options.files, authority },
            ).save();
            if (!convId || !authority.isCurrent()) return;
            const temporary = isTemporaryConversationById(
              useChatStore.getState().conversations,
              convId,
            );
            const files =
              options.edit?.operation === 'inpaint' ? options.files?.slice(0, 1) : options.files;
            await executeNewImageGenerationTurn({
              authority,
              conversationId: convId,
              userMessageId,
              assistantMessageId,
              prompt,
              ...(files ? { files } : {}),
              requestedAspect,
              imageRequest,
              temporary,
              ...(requestedModel ? { requestedModel } : {}),
            });
          } finally {
            releaseImageTranscriptMutation(mutationIds);
          }
        } catch (error) {
          if (authority.isCurrent())
            toast.error(toUserMessage(error, 'Image generation could not be started.'));
        } finally {
          sendingConversationsRef.current.delete(imageGuardKey);
          releaseSendWindow();
        }
      })();
    },
    [
      captureSessionSnapshot,
      displayedConversationId,
      executeNewImageGenerationTurn,
      openMediaRequest,
      releaseImageTranscriptMutation,
      claimSendWindow,
      tryAcquireImageTranscriptMutation,
    ],
  );

  /**
   * Puts a new image into an existing card, never into a new message. The image comes from
   * `generate`: a new request, or one made before the page was reloaded.
   */
  const reviseImage = useCallback(
    async (input: {
      authority: RequestAuthority;
      conversationId: string;
      messageId: string;
      temporary: boolean;
      previousMetadata: MessageMetadata | undefined;
      request: { prompt: string; aspect: ImageAspectRatio; model?: string };
      generate: () => Promise<GeneratedImageResult>;
      /** Whether a failure leaves the saved card waiting, because the image may still arrive. */
      staysPending?: (error: unknown) => boolean;
    }): Promise<{ imageUrl: string; saved: boolean }> => {
      const { authority, conversationId, messageId, temporary, previousMetadata, request } = input;
      let generatedImage: GeneratedImageResult | null = null;
      if (!tryAcquireImageTranscriptMutation([messageId])) {
        throw new Error(
          'Wait for this image card to finish saving before generating a new version.',
        );
      }

      try {
        updateMessage(
          messageId,
          {
            content: '',
            isStreaming: true,
            metadata: imageRegenerationPendingMetadata(previousMetadata, {
              prompt: request.prompt,
              aspectRatio: request.aspect,
              ...(request.model ? { modelId: request.model } : {}),
            }),
          },
          conversationId,
        );
        const getAuthToken = mediaPersistenceToken(authority);
        const finalMetadata = (imageUrl: string): MessageMetadata => {
          const model = generatedImage?.model ?? request.model;
          return imageRevisionMetadata(
            previousMetadata,
            { prompt: request.prompt, aspect: request.aspect, ...(model ? { model } : {}) },
            imageUrl,
          );
        };

        const outcome = await runDurableImageGenerationTurn({
          mode: 'regenerate',
          temporary,
          beforeGenerate: () => undefined,
          generate: async () => {
            generatedImage = await input.generate();
            return generatedImage.imageUrl;
          },
          onGenerated: (imageUrl) => {
            authority.assertCurrent();
            updateMessage(
              messageId,
              {
                content: '',
                metadata: finalMetadata(imageUrl),
              },
              conversationId,
            );
            setAccountUsageBlock(null);
            void refreshManagedUsageSummary();
          },
          persistResult: async (imageUrl) => {
            requireImageMessagePersistence(
              await persistImageGenerationAssistantMessage({
                conversationId,
                messageId,
                model: generatedImage?.model ?? request.model,
                metadata: finalMetadata(imageUrl),
                getAuthToken,
                updateMessage: (id, updates) => updateMessage(id, updates, conversationId),
              }),
            );
          },
        });

        authority.assertCurrent();
        if (outcome.status === 'completed') {
          removeImageTranscriptRecovery(messageId);
          return { imageUrl: outcome.imageUrl, saved: true };
        }

        if (outcome.status === 'result-persistence-failed') {
          const metadata = finalMetadata(outcome.imageUrl);
          setImageTranscriptRecovery({
            authority,
            phase: 'result',
            status: 'failed',
            conversationId,
            assistantMessageId: messageId,
            ...(metadata.imageGenModel ? { model: metadata.imageGenModel } : {}),
            metadata,
          });
          // The provider work succeeded. Resolve with that asset so the open
          // revision panel displays it; the page-level notice above is the
          // explicit persistence failure and retries only this same row.
          return { imageUrl: outcome.imageUrl, saved: false };
        }

        const generationError = outcome.error;
        // Put the card back in a usable state, then durably save that exact
        // terminal state before rejecting back into the open revision panel.
        // This preserves a structured Retry-After across a reload without
        // issuing another provider request. A failed row save enters the same
        // explicit transcript-recovery flow as an already-created asset.
        const failure = applyImageError(messageId, generationError, conversationId);
        if (!temporary && !input.staysPending?.(generationError)) {
          const persistence = await persistImageGenerationAssistantMessage({
            conversationId,
            messageId,
            model: failure.metadata.imageGenModel,
            metadata: failure.metadata,
            content: failure.content,
            getAuthToken,
            updateMessage: (id, updates) => updateMessage(id, updates, conversationId),
          });
          authority.assertCurrent();
          if (!persistence.ok) {
            setImageTranscriptRecovery({
              authority,
              phase: 'result',
              kind: 'generation-failure',
              status: 'failed',
              conversationId,
              assistantMessageId: messageId,
              ...(failure.metadata.imageGenModel ? { model: failure.metadata.imageGenModel } : {}),
              metadata: failure.metadata,
              ...(failure.content ? { content: failure.content } : {}),
            });
          } else {
            removeImageTranscriptRecovery(messageId);
          }
        }
        throw generationError;
      } finally {
        // A retired session cannot settle a replacement transcript.
        if (authority.isCurrent()) updateMessage(messageId, { isStreaming: false }, conversationId);
        releaseImageTranscriptMutation([messageId]);
      }
    },
    [
      updateMessage,
      applyImageError,
      refreshManagedUsageSummary,
      releaseImageTranscriptMutation,
      removeImageTranscriptRecovery,
      setAccountUsageBlock,
      setImageTranscriptRecovery,
      tryAcquireImageTranscriptMutation,
    ],
  );

  // Called by ImageGenerationCard (edit panel, aspect ratio, Try again), which shows the image the
  // promise resolves with.
  const handleRegenerateImageInPlace = useCallback(
    async (messageId: string, opts: ImageRevisionRequest): Promise<string> => {
      const session = captureSessionSnapshot();
      if (!session) throw new Error('Not authenticated');
      const authority = createRequestAuthority(session);
      const imageRequest = resolveImageGenerationRequestOptions(
        opts.aspectRatio,
        opts.modelId,
        opts.edit,
      );
      const requestedAspect: ImageAspectRatio = imageRequest.aspectRatio ?? 'auto';
      const requestedModel = imageRequest.model;
      // Capture the owning conversation up front; the
      // regeneration awaits a slow provider call the user can navigate away
      // from, and every write below must still land on THIS transcript.
      const ownerConversationId = displayedConversationId;
      if (!ownerConversationId) {
        throw new Error(
          'The owning conversation is unavailable, so the image was not regenerated.',
        );
      }
      const temporary = isTemporaryConversationById(
        useChatStore.getState().conversations,
        ownerConversationId,
      );

      const previousMetadata = readMessageMetadata(ownerConversationId, messageId);
      const resumeJobId =
        previousMetadata?.imageJobId &&
        !opts.edit &&
        previousMetadata.imageGenPrompt === opts.prompt &&
        previousMetadata.imageGenAspect === requestedAspect &&
        (requestedModel === undefined || previousMetadata.imageGenModel === requestedModel)
          ? previousMetadata.imageJobId
          : undefined;
      const request = {
        prompt: opts.prompt,
        aspect: requestedAspect,
        ...(requestedModel ? { model: requestedModel } : {}),
      };
      const revised = await reviseImage({
        authority,
        conversationId: ownerConversationId,
        messageId,
        temporary,
        previousMetadata,
        request,
        generate: () =>
          generateImage(opts.prompt, {
            ...imageRequest,
            authority,
            cancelScope: ownerConversationId,
            conversationId: ownerConversationId,
            ...(resumeJobId ? { resumeJobId } : {}),
            ...(temporary
              ? {}
              : {
                  beforeRequest: (requestKey, stopped) =>
                    persistPendingImageCard({
                      stopped,
                      conversationId: ownerConversationId,
                      messageId,
                      model: previousMetadata?.imageGenModel ?? requestedModel,
                      metadata: imagePendingMetadata(previousMetadata, {
                        requestKey,
                        requestedAt: new Date().toISOString(),
                        ...request,
                      }),
                      getAuthToken: mediaPersistenceToken(authority),
                    }),
                }),
          }),
      });
      if (revised.saved) {
        void notifyJobComplete({
          title: IMAGE_DONE_TITLE,
          body: opts.prompt,
          conversationId: ownerConversationId,
        });
      }
      return revised.imageUrl;
    },
    [
      generateImage,
      displayedConversationId,
      captureSessionSnapshot,
      readMessageMetadata,
      reviseImage,
    ],
  );

  // A card saved before its image arrived belongs to a page that was reloaded or closed, or to
  // another tab. The server goes on making the image, so the card waits for that one.
  const followedImagesRef = useRef<Set<string>>(new Set());
  useLayoutEffect(() => {
    if (!displayedConversationId) return;
    const session = captureSessionSnapshot();
    if (!session) return;
    for (const message of displayedMessages) {
      const pending = message.metadata?.imagePending;
      if (
        message.role !== 'assistant' ||
        typeof pending?.requestKey !== 'string' ||
        message.isStreaming ||
        isImageRequestActive(pending.requestKey) ||
        followedImagesRef.current.has(pending.requestKey)
      ) {
        continue;
      }
      followedImagesRef.current.add(pending.requestKey);
      const authority = createRequestAuthority(session);
      void reviseImage({
        authority,
        conversationId: displayedConversationId,
        messageId: message.id,
        temporary: false,
        previousMetadata: message.metadata,
        request: {
          prompt: pending.prompt,
          aspect: pending.aspect as ImageAspectRatio,
          ...(pending.model ? { model: pending.model } : {}),
        },
        generate: () =>
          followImage(pending.requestKey, {
            authority,
            cancelScope: displayedConversationId,
            requestedAt: Date.parse(pending.requestedAt) || 0,
          }),
        // Neither answer is about the image: the tab that asked for it saves how it ended.
        staysPending: (error) =>
          error instanceof MediaGenerationApiError &&
          (error.code === IMAGE_GENERATION_TIMEOUT_CODE || error.code === IMAGE_NOT_STARTED_CODE),
      }).catch(() => undefined);
    }
  }, [
    authLoaded,
    captureSessionSnapshot,
    displayedConversationId,
    displayedMessages,
    followImage,
    reviseImage,
    userId,
  ]);

  const handleRetryImageTranscriptRecovery = useCallback(
    async (recovery: ImageTranscriptRecovery): Promise<void> => {
      // Legacy in-memory records can bind here, but an observed owner is never replaced.
      const session = recovery.authority ? null : captureSessionSnapshot();
      const authority = recovery.authority ?? (session ? createRequestAuthority(session) : null);
      if (!authority?.isCurrent()) return;
      recovery = { ...recovery, authority };
      setImageTranscriptRecovery(recovery);
      const mutationKeys = imageTranscriptMutationKeys(recovery);
      const ownerMessages = selectConversationAllRows(recovery.conversationId)(
        useChatStore.getState(),
      );
      if (recovery.phase === 'prompt') {
        const promptMessage = ownerMessages.find(
          (message) => message.id === recovery.userMessageId && message.role === 'user',
        );
        if (!promptMessage || promptMessage.content !== recovery.prompt) {
          removeImageTranscriptRecovery(recovery.assistantMessageId);
          toast.error('That image prompt is no longer in this chat. No provider was called.');
          return;
        }
      } else {
        const resultMessage = ownerMessages.find(
          (message) => message.id === recovery.assistantMessageId,
        );
        if (!resultMessage) {
          removeImageTranscriptRecovery(recovery.assistantMessageId);
          toast.error('That chat card was removed. The image remains available in Library.');
          return;
        }
        if (resultMessage.isStreaming) {
          toast.error('Wait for the current image update to finish, then retry saving its card.');
          return;
        }
        if (resultMessage.metadata?.imageUrl !== recovery.metadata.imageUrl) {
          toast.error('A newer image is already shown here, so the older card was not restored.');
          return;
        }
      }

      if (
        recovery.phase === 'prompt' &&
        sendingConversationsRef.current.has(recovery.conversationId)
      ) {
        toast.error('Wait for the current turn to finish, then retry saving this image prompt.');
        return;
      }

      if (!tryAcquireImageTranscriptMutation(mutationKeys)) {
        toast.error(
          'Wait for the current chat change to finish, then retry saving this image turn.',
        );
        return;
      }
      setImageTranscriptRecovery({ ...recovery, status: 'retrying' });

      let releaseSendWindow: (() => void) | undefined;
      if (recovery.phase === 'prompt') {
        sendingConversationsRef.current.add(recovery.conversationId);
        releaseSendWindow = claimSendWindow();
      }

      try {
        if (recovery.phase === 'prompt') {
          await executeNewImageGenerationTurn({
            authority,
            conversationId: recovery.conversationId,
            userMessageId: recovery.userMessageId,
            assistantMessageId: recovery.assistantMessageId,
            prompt: recovery.prompt,
            ...(recovery.files ? { files: recovery.files } : {}),
            requestedAspect: recovery.requestedAspect,
            imageRequest: recovery.imageRequest,
            temporary: false,
            ...(recovery.requestedModel ? { requestedModel: recovery.requestedModel } : {}),
          });
          return;
        }

        const getAuthToken = mediaPersistenceToken(authority);
        requireImageMessagePersistence(
          await persistImageGenerationAssistantMessage({
            conversationId: recovery.conversationId,
            messageId: recovery.assistantMessageId,
            ...mediaRowParent(recovery.conversationId, recovery.assistantMessageId),
            model: recovery.model,
            metadata: recovery.metadata,
            ...(recovery.content ? { content: recovery.content } : {}),
            getAuthToken,
            updateMessage: (id, updates) => updateMessage(id, updates, recovery.conversationId),
          }),
        );
        authority.assertCurrent();
        removeImageTranscriptRecovery(recovery.assistantMessageId);
      } catch {
        // The persistence mechanic already logs and toasts its exact error. Keep
        // the durable asset + same client UUID available for another safe retry.
        if (authority.isCurrent()) setImageTranscriptRecovery({ ...recovery, status: 'failed' });
      } finally {
        releaseImageTranscriptMutation(mutationKeys);
        if (recovery.phase === 'prompt') {
          sendingConversationsRef.current.delete(recovery.conversationId);
        }
        releaseSendWindow?.();
      }
    },
    [
      claimSendWindow,
      executeNewImageGenerationTurn,
      captureSessionSnapshot,
      releaseImageTranscriptMutation,
      removeImageTranscriptRecovery,
      setImageTranscriptRecovery,
      tryAcquireImageTranscriptMutation,
      updateMessage,
    ],
  );

  const videoMessageAuthoritiesRef = useRef<Map<string, RequestAuthority>>(new Map());
  const videoTaskAuthoritiesRef = useRef<Map<string, RequestAuthority>>(new Map());
  const watchedVideoTasksRef = useRef<Set<string>>(new Set());
  const autoResumedVideoTasksRef = useRef<Set<string>>(new Set());
  const videoInputImagesRef = useRef<Map<string, VideoInputImages>>(new Map());
  const videoRequestFilesRef = useRef<Map<string, File[]>>(new Map());

  /** Watch one durable task without ever repeating its provider-start POST. */
  const watchVideoMessage = useCallback(
    async (input: {
      conversationId: string;
      messageId: string;
      taskId: string;
      localJobId?: string;
      authority?: RequestAuthority;
    }) => {
      const existing =
        videoTaskAuthoritiesRef.current.get(input.taskId) ??
        input.authority ??
        videoMessageAuthoritiesRef.current.get(input.messageId);
      // A restored task is admitted for observation here, not assigned historical provenance.
      const session = existing ? null : captureSessionSnapshot();
      const authority = existing ?? (session ? createRequestAuthority(session) : null);
      if (!authority?.isCurrent()) return;
      autoResumedVideoTasksRef.current.add(input.taskId);
      videoTaskAuthoritiesRef.current.set(input.taskId, authority);
      videoMessageAuthoritiesRef.current.set(input.messageId, authority);
      if (watchedVideoTasksRef.current.has(input.taskId)) return;
      watchedVideoTasksRef.current.add(input.taskId);

      const previous = readMessageMetadata(input.conversationId, input.messageId);
      updateMessage(
        input.messageId,
        {
          isStreaming: true,
          content: '',
          metadata: {
            ...(previous ?? {}),
            toolType: 'video-generation',
            videoTaskId: input.taskId,
            videoStatus:
              previous?.videoStatus === 'processing' ? 'processing' : ('queued' as const),
            videoError: undefined,
          },
        },
        input.conversationId,
      );

      try {
        const result = await watchVideoGeneration(input.taskId, {
          authority,
          ...(input.localJobId ? { localJobId: input.localJobId } : {}),
          onProgress: (update) => {
            if (!authority.isCurrent()) return;
            const running = readMessageMetadata(input.conversationId, input.messageId);
            updateMessage(
              input.messageId,
              {
                isStreaming: true,
                content: '',
                metadata: {
                  ...(running ?? {}),
                  toolType: 'video-generation',
                  videoTaskId: input.taskId,
                  videoStatus: update.taskStatus,
                  ...(update.progress === undefined ? {} : { videoProgress: update.progress }),
                  videoError: undefined,
                },
              },
              input.conversationId,
            );
          },
        });
        if (!authority.isCurrent()) return;
        const current = readMessageMetadata(input.conversationId, input.messageId);
        if (result.status === 'completed') {
          videoInputImagesRef.current.delete(input.messageId);
          videoRequestFilesRef.current.delete(input.messageId);
          updateMessage(
            input.messageId,
            {
              content: '',
              isStreaming: false,
              metadata: {
                ...(current ?? {}),
                toolType: 'video-generation',
                videoTaskId: input.taskId,
                videoStatus: 'completed',
                videoUrl: result.videoUrl,
                ...(result.thumbnailUrl ? { thumbnailUrl: result.thumbnailUrl } : {}),
                videoError: undefined,
              },
            },
            input.conversationId,
          );
          void notifyJobComplete({
            title: VIDEO_DONE_TITLE,
            conversationId: input.conversationId,
          });
          return;
        }
        if (result.status === 'failed') {
          updateMessage(
            input.messageId,
            {
              content: `Video generation failed: ${result.error}`,
              isStreaming: false,
              metadata: {
                ...(current ?? {}),
                toolType: 'video-generation',
                videoTaskId: input.taskId,
                videoStatus: 'failed',
                videoError: result.error,
                videoRetryable: true,
              },
            },
            input.conversationId,
          );
          return;
        }

        // Five minutes is only the browser observation deadline. The paid job
        // remains active under Workflow ownership and this same bubble exposes
        // a resume control; no failure row or second POST is created.
        updateMessage(
          input.messageId,
          {
            content: '',
            isStreaming: false,
            metadata: {
              ...(current ?? {}),
              toolType: 'video-generation',
              videoTaskId: input.taskId,
              videoStatus: result.taskStatus,
              ...(result.progress === undefined ? {} : { videoProgress: result.progress }),
              videoError: undefined,
            },
          },
          input.conversationId,
        );
      } catch (error) {
        // A status-network failure says nothing about the provider outcome.
        // Keep the task resumable and let Workflow continue unattended.
        if (!authority.isCurrent()) return;
        const current = readMessageMetadata(input.conversationId, input.messageId);
        updateMessage(
          input.messageId,
          {
            content: '',
            isStreaming: false,
            metadata: {
              ...(current ?? {}),
              toolType: 'video-generation',
              videoTaskId: input.taskId,
              videoStatus:
                current?.videoStatus === 'processing' ? 'processing' : ('queued' as const),
              videoError:
                error instanceof Error
                  ? error.message
                  : 'Could not check video status. The task is still resumable.',
              videoRetryable: false,
            },
          },
          input.conversationId,
        );
      } finally {
        watchedVideoTasksRef.current.delete(input.taskId);
      }
    },
    [readMessageMetadata, updateMessage, watchVideoGeneration, captureSessionSnapshot],
  );

  // ---------------------------------------------------------------------------
  // handleGenerateVideo – durable ChatGPT-style start/watch split.
  // ---------------------------------------------------------------------------
  const handleGenerateVideo = useCallback(
    (
      prompt: string,
      videoOptions?: {
        authority?: RequestAuthority;
        modelId?: string;
        aspectRatio?: string;
        resolution?: string;
        durationSecs?: number;
        inputImages?: VideoInputImages;
        files?: File[];
        attachments?: Attachment[];
      },
    ): false | void => {
      const session = videoOptions?.authority ? null : captureSessionSnapshot();
      const authority =
        videoOptions?.authority ?? (session ? createRequestAuthority(session) : null);
      if (!authority?.isCurrent()) return false;
      const videoGuardKey = displayedConversationId || NEW_CHAT_SEND_GUARD_KEY;
      if (sendingConversationsRef.current.has(videoGuardKey)) {
        toast.error(BLOCKED_SEND_TOAST);
        return false;
      }
      sendingConversationsRef.current.add(videoGuardKey);
      const releaseSendWindow = claimSendWindow();
      void (async () => {
        try {
          const userMessageId = crypto.randomUUID();
          const convId = await openMediaRequest(
            {
              id: userMessageId,
              role: 'user',
              content: prompt,
              createdAt: new Date().toISOString(),
              ...(videoOptions?.attachments ? { attachments: videoOptions.attachments } : {}),
            },
            { title: VIDEO_GENERATION_TITLE, files: videoOptions?.files, authority },
          ).save();
          if (!convId || !authority.isCurrent()) return;

          const isTemporaryConversation = isTemporaryConversationById(
            useChatStore.getState().conversations,
            convId,
          );
          const getAuthToken = mediaPersistenceToken(authority);
          const updateOwnMessage = (id: string, updates: Partial<Message>) => {
            authority.assertCurrent();
            updateMessage(id, updates, convId);
          };

          let assistantMessageId = crypto.randomUUID();
          videoMessageAuthoritiesRef.current.set(assistantMessageId, authority);
          const videoInputKind = videoInputKindOf(videoOptions?.inputImages);
          const placeholderMetadata: MessageMetadata = {
            toolType: 'video-generation',
            videoStatus: 'queued',
            // Sizes MediaGenerationPlaceholder to the requested shape before the
            // provider returns anything, so the transcript doesn't jump later.
            ...(videoOptions?.aspectRatio ? { videoAspect: videoOptions.aspectRatio } : {}),
            ...(videoOptions?.resolution ? { videoResolution: videoOptions.resolution } : {}),
            ...(videoOptions?.durationSecs ? { videoDurationSecs: videoOptions.durationSecs } : {}),
            ...(videoInputKind ? { videoInputKind } : {}),
          };
          addMediaAnswer(
            {
              id: assistantMessageId,
              role: 'assistant',
              content: '',
              isStreaming: true,
              createdAt: new Date().toISOString(),
              // No videoUrl: the shimmer branch is keyed off its absence.
              metadata: placeholderMetadata,
            },
            userMessageId,
            convId,
          );

          try {
            const storePictures = (id: string) =>
              storeRequestPictures(
                videoOptions?.files,
                { id, conversationId: convId, temporary: isTemporaryConversation },
                authority,
              );
            if (isTemporaryConversation) storePictures(userMessageId);
            const startResult = await startVideoAfterTranscriptCommit({
              temporary: isTemporaryConversation,
              persistPrompt: async () => {
                const saved = requireImageMessagePersistence(
                  await persistImageGenerationUserMessage({
                    conversationId: convId,
                    messageId: userMessageId,
                    ...mediaRowParent(convId, userMessageId),
                    content: prompt,
                    ...(videoOptions?.attachments ? { attachments: videoOptions.attachments } : {}),
                    getAuthToken,
                    updateMessage: updateOwnMessage,
                  }),
                );
                await storePictures(saved.messageId)();
              },
              persistPlaceholder: async () => {
                const persisted = requireImageMessagePersistence(
                  await persistImageGenerationAssistantMessage({
                    conversationId: convId,
                    messageId: assistantMessageId,
                    ...mediaRowParent(convId, assistantMessageId),
                    model: undefined,
                    metadata: placeholderMetadata,
                    getAuthToken,
                    updateMessage: updateOwnMessage,
                  }),
                );
                authority.assertCurrent();
                assistantMessageId = persisted.messageId;
                videoMessageAuthoritiesRef.current.set(assistantMessageId, authority);
              },
              start: () => {
                authority.assertCurrent();
                if (videoOptions?.inputImages) {
                  videoInputImagesRef.current.set(assistantMessageId, videoOptions.inputImages);
                }
                if (videoOptions?.files) {
                  videoRequestFilesRef.current.set(assistantMessageId, videoOptions.files);
                }
                return startVideoGeneration(prompt, {
                  authority,
                  ...(videoOptions?.modelId ? { modelId: videoOptions.modelId } : {}),
                  // Composer's aspect/quality pills. Omitted when absent so the
                  // route keeps applying its own defaults for other callers.
                  ...(videoOptions?.aspectRatio
                    ? {
                        aspectRatio: videoOptions.aspectRatio as NonNullable<
                          GenerateVideoOptions['aspectRatio']
                        >,
                      }
                    : {}),
                  ...(videoOptions?.resolution
                    ? {
                        resolution: videoOptions.resolution as NonNullable<
                          GenerateVideoOptions['resolution']
                        >,
                      }
                    : {}),
                  ...(videoOptions?.durationSecs !== undefined
                    ? { durationSecs: videoOptions.durationSecs }
                    : {}),
                  ...(videoOptions?.inputImages ? { inputImages: videoOptions.inputImages } : {}),
                  conversationId: convId,
                  ...(!isTemporaryConversation ? { assistantMessageId } : {}),
                });
              },
            });
            if (!authority.isCurrent()) return;
            if (!startResult.ok) {
              const message = `Video was not started because the ${startResult.phase} could not be saved. Try again to recover this turn.`;
              updateOwnMessage(assistantMessageId, {
                content: message,
                isStreaming: false,
                metadata: {
                  ...placeholderMetadata,
                  videoStatus: 'failed',
                  videoError: message,
                },
              });
              return;
            }

            const started = startResult.started;
            const startedMetadata: MessageMetadata = {
              toolType: 'video-generation',
              videoTaskId: started.taskId,
              videoStatus: started.status,
              videoProvider: started.provider,
              videoModel: started.model,
              // Carried forward from placeholderMetadata: the placeholder stays
              // sized correctly for the whole in-flight window, not just the
              // instant before the start request resolves.
              ...(videoOptions?.aspectRatio ? { videoAspect: videoOptions.aspectRatio } : {}),
              ...(videoOptions?.resolution ? { videoResolution: videoOptions.resolution } : {}),
              ...(videoOptions?.durationSecs
                ? { videoDurationSecs: videoOptions.durationSecs }
                : {}),
              ...(videoInputKind ? { videoInputKind } : {}),
            };
            updateOwnMessage(assistantMessageId, {
              content: '',
              model: started.model,
              provider: started.provider,
              isStreaming: true,
              metadata: startedMetadata,
            });
            autoResumedVideoTasksRef.current.add(started.taskId);
            await watchVideoMessage({
              authority,
              conversationId: convId,
              messageId: assistantMessageId,
              taskId: started.taskId,
              localJobId: started.localJobId,
            });
          } catch (err) {
            if (!authority.isCurrent()) return;
            // A tier refusal must land as an InlinePaywallCard, not a toast or
            // a raw error bubble: ChatMessageList swaps the whole row for the
            // card whenever `metadata.paywall` is present. `isPaywall` is the
            // hook's own classification of the route's 403
            // (`code: 'plan_upgrade_required'`), so this does not re-parse
            // error strings.
            const paywall =
              err instanceof MediaGenerationApiError
                ? resolveMediaPaywallSlot({
                    feature: 'video',
                    refusal: err,
                    currentTier: subscriptionTier,
                    usage: managedUsageSummary,
                  })
                : null;
            const publicError = toUserMessage(
              err,
              'Video generation could not be started. Try again.',
            );

            // A MediaGenerationApiError proves that an HTTP response arrived.
            // Persist that definite rejection only through the server CAS: if
            // job creation already bound videoTaskId, the current durable row
            // wins and is resumed instead of being overwritten. A fetch-level
            // transport error is ambiguous and never enters this mutation.
            if (!isTemporaryConversation && !paywall && err instanceof MediaGenerationApiError) {
              try {
                const projection = await persistDefiniteVideoStartFailure({
                  conversationId: convId,
                  messageId: assistantMessageId,
                  publicError,
                  authority,
                });
                updateOwnMessage(assistantMessageId, {
                  content: projection.content,
                  model: projection.model,
                  provider: projection.provider,
                  isStreaming: false,
                  metadata: projection.metadata,
                });
                const taskId = projection.metadata.videoTaskId;
                const status = projection.metadata.videoStatus;
                if (
                  !projection.applied &&
                  typeof taskId === 'string' &&
                  (status === 'queued' || status === 'processing')
                ) {
                  await watchVideoMessage({
                    authority,
                    conversationId: convId,
                    messageId: assistantMessageId,
                    taskId,
                  });
                }
                return;
              } catch (projectionError) {
                if (!authority.isCurrent()) return;
                console.warn(
                  '[video] Definite start failure could not be projected; reload recovery remains available.',
                  projectionError,
                );
              }
            }

            const content = paywall
              ? ''
              : err instanceof MediaGenerationApiError
                ? `Video generation failed: ${publicError}`
                : `Video start response was interrupted: ${publicError}. Reload this chat to recover any accepted task before trying again.`;
            const failureMetadata: MessageMetadata = {
              toolType: 'video-generation',
              videoStatus: 'failed',
              videoError: content || undefined,
              ...(paywall ? { paywall } : {}),
            };
            updateOwnMessage(assistantMessageId, {
              isStreaming: false,
              content,
              metadata: failureMetadata,
            });
            // A recognized pre-job account refusal is safe to persist. Other
            // transport failures may have lost a response after the server
            // bound a durable task; never overwrite that server-owned task id.
            if (!isTemporaryConversation && paywall) {
              await persistImageGenerationAssistantMessage({
                conversationId: convId,
                messageId: assistantMessageId,
                model: undefined,
                metadata: failureMetadata,
                content,
                getAuthToken,
                updateMessage: updateOwnMessage,
              });
            }
          }
        } catch (error) {
          if (authority.isCurrent())
            toast.error(toUserMessage(error, 'Video generation could not be started.'));
        } finally {
          sendingConversationsRef.current.delete(videoGuardKey);
          releaseSendWindow();
        }
      })();
    },
    [
      displayedConversationId,
      openMediaRequest,
      updateMessage,
      startVideoGeneration,
      watchVideoMessage,
      captureSessionSnapshot,
      claimSendWindow,
      storeRequestPictures,
      subscriptionTier,
      managedUsageSummary,
    ],
  );

  // A loaded queued/processing row resumes with status GET only. The set gives
  // each task one automatic observation window per mounted page; after the
  // five-minute deadline the explicit Resume button owns subsequent windows.
  useEffect(() => {
    if (!displayedConversationId) return;
    for (const message of displayedMessages) {
      const taskId = message.metadata?.videoTaskId;
      const status = message.metadata?.videoStatus;
      if (
        message.role !== 'assistant' ||
        typeof taskId !== 'string' ||
        (status !== 'queued' && status !== 'processing') ||
        autoResumedVideoTasksRef.current.has(taskId)
      ) {
        continue;
      }
      void watchVideoMessage({
        conversationId: displayedConversationId,
        messageId: message.id,
        taskId,
      });
    }
  }, [displayedConversationId, displayedMessages, watchVideoMessage, authLoaded, userId]);

  const handleResumeVideo = useCallback(
    (messageId: string) => {
      if (!displayedConversationId) return;
      const message = displayedMessages.find((candidate) => candidate.id === messageId);
      const taskId = message?.metadata?.videoTaskId;
      const status = message?.metadata?.videoStatus;
      if (typeof taskId !== 'string' || (status !== 'queued' && status !== 'processing')) return;
      void watchVideoMessage({
        conversationId: displayedConversationId,
        messageId,
        taskId,
      });
    },
    [displayedConversationId, displayedMessages, watchVideoMessage],
  );

  const handleRetryVideo = useCallback(
    (messageId: string) => {
      if (!displayedConversationId || isStreaming) return;
      const assistantMessage = displayedMessages.find((candidate) => candidate.id === messageId);
      if (
        assistantMessage?.metadata?.videoStatus !== 'failed' ||
        assistantMessage.metadata.videoRetryable !== true
      ) {
        return;
      }
      const retryPlan = planRegenerateRollback(displayedMessages, messageId);
      const userMessage = retryPlan ? displayedMessages[retryPlan.userIndex] : undefined;
      if (!userMessage) return;
      if (isTrialExhausted) {
        handleOpenUpgradeDialog();
        return;
      }
      const authority = videoMessageAuthoritiesRef.current.get(messageId);
      if (authority && !authority.isCurrent()) return;
      const failed = assistantMessage.metadata;
      const inputs = resolveVideoRetryInputs(
        failed.videoInputKind,
        videoInputImagesRef.current.get(messageId),
      );
      if (!inputs.ok) {
        updateMessage(
          messageId,
          {
            content: inputs.message,
            metadata: { ...failed, videoRetryable: false, videoError: inputs.message },
          },
          displayedConversationId,
        );
        return;
      }
      const { inputImages } = inputs;
      const files = videoRequestFilesRef.current.get(messageId);
      videoInputImagesRef.current.delete(messageId);
      videoRequestFilesRef.current.delete(messageId);
      handleGenerateVideo(userMessage.content, {
        authority,
        ...(inputImages ? { inputImages } : {}),
        ...(userMessage.attachments?.length
          ? { attachments: userMessage.attachments }
          : files
            ? { files }
            : {}),
        ...(typeof failed.videoModel === 'string' ? { modelId: failed.videoModel } : {}),
        ...(typeof failed.videoAspect === 'string' ? { aspectRatio: failed.videoAspect } : {}),
        ...(typeof failed.videoResolution === 'string'
          ? { resolution: failed.videoResolution }
          : {}),
        ...(typeof failed.videoDurationSecs === 'number'
          ? { durationSecs: failed.videoDurationSecs }
          : {}),
      });
    },
    [
      displayedConversationId,
      displayedMessages,
      handleGenerateVideo,
      handleOpenUpgradeDialog,
      isStreaming,
      isTrialExhausted,
      updateMessage,
    ],
  );

  /**
   * Stop targets the conversation this composer is rendered for, not whatever
   * request started most recently, so the abort and the store teardown agree.
   */
  const imageTurnActive = useMemo(
    () =>
      displayedMessages.some(
        (message) => message.isStreaming && message.metadata?.toolType === 'image-generation',
      ),
    [displayedMessages],
  );

  const { requestStop: requestCouncilStop, atWork: councilAtWork } = useCouncilTurns(
    displayedConversationId,
    displayedMessages,
  );
  const handleStopGeneration = useCallback(() => {
    if (requestCouncilStop) {
      requestCouncilStop(confirmDestructive);
      return;
    }
    if (displayedConversationId && cancelImageGenerations(displayedConversationId)) return;
    stopGeneration(displayedConversationId ?? undefined);
  }, [confirmDestructive, requestCouncilStop, stopGeneration, displayedConversationId]);

  const handleSteerQueuedMessage = useCallback(
    async (message: string) =>
      displayedConversationId ? steerActiveTurn(displayedConversationId, message) : null,
    [steerActiveTurn, displayedConversationId],
  );

  const typedImageScopeKey = JSON.stringify([
    userId,
    activeModelId,
    displayedConversationId,
    activeProjectId,
    conversationProjectId,
    conversationHoldsLocalTurns(displayedMessages),
    subscriptionTier,
    billingPolicyReady,
    mediaWorkspacePolicy.policy?.organizationId,
    mediaWorkspacePolicy.policy?.revision,
  ]);
  const typedImageScopeRef = useRef({ key: typedImageScopeKey, revision: 0 });
  if (typedImageScopeRef.current.key !== typedImageScopeKey) {
    typedImageScopeRef.current = {
      key: typedImageScopeKey,
      revision: typedImageScopeRef.current.revision + 1,
    };
  }
  useEffect(
    () => () => {
      typedImageScopeRef.current = { key: '', revision: typedImageScopeRef.current.revision + 1 };
    },
    [],
  );
  const handleSend = useCallback(
    (
      content: string,
      attachments?: File[],
      skillId?: string,
      meta?: SendMeta,
      voiceOwner?: { conversationId: string; authority: RequestAuthority },
    ): false | typeof SEND_GUARD_BLOCKED | void => {
      if (voiceOwner && !voiceOwner.authority.isCurrent()) return false;
      const session = voiceOwner?.authority.session ?? captureSessionSnapshot();
      if (localModelSelection === null && (!session || !session.isCurrent())) return false;
      if (meta?.council) {
        if (localModelSelection !== null || draftStaysOnDevice || temporaryChatActive) return false;
        void sendContent(content, { session: session ?? undefined, meta });
        return lastSendGuardBlockedRef.current ? SEND_GUARD_BLOCKED : undefined;
      }
      let resolvedMeta = skillId && !meta?.skillName ? { ...meta, skillName: skillId } : meta;
      const outgoingContent = content;
      const mediaOverride = freeQuotaSelection(resolvedMeta?.modelOverrideId);
      const targetModelId =
        mediaOverride?.category === 'image' || mediaOverride?.category === 'video'
          ? resolvedMeta!.modelOverrideId!
          : activeModelId;

      const servingModelId = routeFreeModelTurn({
        model: targetModelId,
        planTier: subscriptionTier,
        choices: {
          searchRequested: resolvedMeta?.searchRequested,
          research: resolvedMeta?.researchEnabled,
          codeExecution: resolvedMeta?.codeExecutionEnabled,
          officeCreation: resolvedMeta?.officeCreationEnabled,
          skillName: resolvedMeta?.skillName,
          mcpContext: resolvedMeta?.mcpContext,
          attachments: attachments?.map(freeModelAttachmentKind),
        },
      }).model;
      const providerNotice = freeModelNoticeFor(servingModelId);
      if (providerNotice && providerConsentStatusOf(providerNotice.providerId) === 'missing') {
        if (voiceOwner) return false;
        setPendingProviderNotice({
          notice: providerNotice,
          send: {
            session: session!,
            content: outgoingContent,
            attachments,
            meta: resolvedMeta,
            conversationId: displayedConversationId ?? null,
            keptInComposer: resolvedMeta?.queuedFollowUp !== true,
          },
          offersAuto: freeQuotaChatOffering(servingModelId) !== null,
        });
        return false;
      }

      // Natural-language image requests use the existing media harness even
      // when the user has not manually toggled Image mode. This interception
      // must happen before the chat-completions route because media models use
      // provider media endpoints, not text-chat adapters. A diagram, chart or
      // vector is not raster work: it stays a chat turn the Artifacts system
      // renders, rather than a picture of a diagram.
      const localTaskType = classifyTaskLocally(content, []).type;
      const hasExplicitArtifactDestination = explicitlyRequestsArtifact(content);
      if (
        !voiceOwner &&
        !attachments?.length &&
        (localTaskType === 'image_generation' || hasExplicitArtifactDestination)
      ) {
        const visualRoute = routeVisualRequest({ prompt: content, hasSourceImage: false });
        if (visualRoute.destination === 'artifact') {
          resolvedMeta = {
            ...resolvedMeta,
            artifactInstruction: visualRoute.target.directive,
          };
        } else if (
          !requestsSeparateImageResources(content) &&
          !conversationHoldsLocalTurns(displayedMessages) &&
          !changesImageInConversation(content, displayedMessages) &&
          (getProviderModeForModel(targetModelId) === 'ManagedGateway' ||
            getProviderModeForModel(targetModelId) === 'ManagedNative') &&
          !freeQuotaSelection(targetModelId) &&
          // A plan without image generation sends the turn as chat, where the
          // reply says where it starts and offers what the plan can do.
          canUseCapabilityWithCredits(subscriptionTier, 'image_generation', creditsPay) &&
          IMAGE_MODELS.length > 0
        ) {
          // No model is named: the server runs the account's Settings choice,
          // otherwise Automatic. An edit of a picture already in this chat is
          // not intercepted: the chat turn's edit tool sends that picture as
          // the source, where this text-to-image path would redraw it.
          return handleGenerateImage(content, {
            aspectRatio: 'auto',
            modelId: IMAGE_MODEL_AUTOMATIC,
          });
        }
      }

      const decision = routeLocalToByokSend({
        sourceConversationId: displayedConversationId,
        conversation: displayedConversation,
        messages: displayedMessages,
        targetModelId,
        outgoingContent,
        startCeremony: (request) => {
          setPendingByokHandoff({
            sourceConversationId: request.sourceConversationId,
            conversationTitle: request.conversationTitle,
            content: outgoingContent,
            attachments,
            meta: resolvedMeta,
            candidates: request.candidates,
          });
          setSelectedHandoffContextIds(request.candidates.map((candidate) => candidate.id));
          setHandoffPreview(null);
          setHandoffError(null);
        },
        send: () => {
          // `sendContent` is async, but the guard-collision branch it may take
          // runs entirely before its first `await`, so `lastSendGuardBlockedRef`
          // is already set by the time this synchronous call returns -- long
          // before the returned promise itself settles. `void` here is
          // discarding the eventual resolution, not this synchronous decision.
          const attachmentUploadAttemptId = attachments?.length ? crypto.randomUUID() : undefined;
          if (attachmentUploadAttemptId && attachments) {
            setAttachmentUploadAttempts((current) => [
              ...current,
              {
                id: attachmentUploadAttemptId,
                content: outgoingContent,
                files: attachments,
                statuses: attachments.map(() => ({ phase: 'preparing' })),
                meta: resolvedMeta,
                ownerConversationId: displayedConversationId,
              },
            ]);
          }
          void sendContent(outgoingContent, {
            ...(voiceOwner ? { conversationId: voiceOwner.conversationId } : {}),
            session: session ?? undefined,
            attachments,
            meta: resolvedMeta,
            attachmentUploadAttemptId,
          });
          if (lastSendGuardBlockedRef.current && attachmentUploadAttemptId) {
            setAttachmentUploadAttempts((current) =>
              current.filter((attempt) => attempt.id !== attachmentUploadAttemptId),
            );
          }
        },
      });

      if (decision === 'ceremony') return false;
      // The composer must not clear a send the guard just refused: it owns the
      // text and attachments the user is about to lose otherwise, and the
      // store-side parkedSend handback is a backstop for a remount, not a
      // substitute for simply not clearing the instance that is still on
      // screen. See `lastSendGuardBlockedRef`'s doc comment above. Distinct
      // from plain `false`: the send this one collided with is still in
      // flight and still owns the composer's shared send-pending flag.
      if (lastSendGuardBlockedRef.current) return SEND_GUARD_BLOCKED;
    },
    [
      creditsPay,
      captureSessionSnapshot,
      localModelSelection,
      displayedConversation,
      displayedConversationId,
      displayedMessages,
      draftStaysOnDevice,
      temporaryChatActive,
      activeModelId,
      subscriptionTier,
      handleGenerateImage,
      sendContent,
      providerConsentStatusOf,
    ],
  );

  const currentHandleSendRef = useRef(handleSend);
  currentHandleSendRef.current = handleSend;

  const handleComposerSend = useCallback(
    (
      content: string,
      attachments?: File[],
      skillId?: string,
      meta?: SendMeta,
      isCurrent?: () => boolean,
    ): ComposerSendResult | Promise<ComposerSendResult> => {
      if (isCurrent && !isCurrent()) return false;
      if (meta?.council) return handleSend(content, undefined, undefined, meta);
      const kept =
        localModelSelection === null
          ? keptAttachmentsRef.current.filter(
              (row) =>
                row.ownerConversationId === displayedConversationId &&
                row.status.phase !== 'failed',
            )
          : [];
      if (kept.length > 0) {
        const result = handleSend(
          content,
          [...kept.map((row) => row.file), ...(attachments ?? [])],
          skillId,
          meta,
        );
        if (result !== false && result !== SEND_GUARD_BLOCKED) {
          changeKeptAttachments((current) => current.filter((row) => !kept.includes(row)));
        }
        return result;
      }
      const providerMode = getProviderModeForModel(activeModelId);
      const typedImage =
        !attachments?.length &&
        !freeQuotaSelection(meta?.modelOverrideId ?? activeModelId) &&
        !requestsSeparateImageResources(content) &&
        !conversationHoldsLocalTurns(displayedMessages) &&
        (providerMode === 'ManagedGateway' || providerMode === 'ManagedNative') &&
        (classifyTaskLocally(content, []).type === 'image_generation' ||
          explicitlyRequestsArtifact(content)) &&
        routeVisualRequest({ prompt: content, hasSourceImage: false }).destination !== 'artifact';
      if (!typedImage) return handleSend(content, attachments, skillId, meta);
      if (!billingPolicyReady) {
        toast.error('Your plan could not be checked. Please retry.');
        return false;
      }
      if (canUseCapabilityWithCredits(subscriptionTier, 'image_generation', creditsPay)) {
        return handleSend(content, attachments, skillId, meta);
      }
      const session = captureSessionSnapshot();
      if (!session || session.userId !== userId) {
        toast.error('Your sign-in could not be verified. Your draft is unchanged; please retry.');
        return false;
      }
      const scope = typedImageScopeRef.current;
      return resolveLimitedFreeMedia('image').then((lookup) => {
        if (
          !session.isCurrent() ||
          typedImageScopeRef.current !== scope ||
          (isCurrent && !isCurrent())
        )
          return false;
        // No free image model for this turn: it is sent as an ordinary chat
        // turn, and the server's reply says where image generation starts and
        // offers what this plan can do, as ChatGPT and Claude answer it.
        if (lookup.status !== 'offered') {
          return currentHandleSendRef.current(content, attachments, skillId, meta);
        }
        return currentHandleSendRef.current(content, attachments, skillId, {
          ...meta,
          workMode: 'chat',
          modelOverrideId: lookup.modelId,
          webSearchEnabled: false,
          codeExecutionEnabled: false,
        });
      });
    },
    [
      creditsPay,
      activeModelId,
      displayedConversationId,
      displayedMessages,
      billingPolicyReady,
      changeKeptAttachments,
      localModelSelection,
      subscriptionTier,
      handleSend,
      captureSessionSnapshot,
      userId,
    ],
  );

  const sendAnswerUiFollowUp = useCallback(
    (text: string) => {
      handleSend(text);
    },
    [handleSend],
  );

  const handleAcceptProviderNotice = useCallback(async () => {
    const pending = pendingProviderNotice;
    if (!pending || pendingProviderNoticeRef.current !== pending) return;
    const session = pending.send?.session ?? captureSessionSnapshot();
    if (!session?.isCurrent()) {
      setPendingProviderNotice((current) => (current === pending ? null : current));
      return;
    }
    const generation = sendPageGenerationRef.current;
    const authority = createRequestAuthority(
      session,
      () =>
        pendingProviderNoticeRef.current === pending &&
        sendPageGenerationRef.current === generation,
    );
    prestreamAuthoritiesRef.current.add(authority);
    try {
      await saveNamedProviderConsent(pending.notice, true, authority);
      authority.assertCurrent();
      setPendingProviderNotice((current) => (current === pending ? null : current));
      if (!pending.send) return;
      if (pending.send.keptInComposer) setComposerClearSignal((value) => value + 1);
      void sendContent(pending.send.content, {
        session: pending.send.session,
        conversationId: pending.send.conversationId ?? undefined,
        attachments: pending.send.attachments,
        meta: pending.send.meta,
      });
    } catch (error) {
      if (!authority.isCurrent()) {
        setPendingProviderNotice((current) => (current === pending ? null : current));
        return;
      }
      throw error;
    } finally {
      prestreamAuthoritiesRef.current.delete(authority);
      authority.retire();
    }
  }, [pendingProviderNotice, sendContent, captureSessionSnapshot]);

  const handleDeclineProviderNotice = useCallback(() => {
    const held = pendingProviderNotice?.send;
    setPendingProviderNotice((current) => (current === pendingProviderNotice ? null : current));
    if (!held || !held.session.isCurrent() || held.keptInComposer) return;
    parkUnsentDraft(held.conversationId, held.content);
    toast.error(
      held.attachments?.length
        ? HELD_QUEUED_ATTACHMENTS_DROPPED_TOAST
        : HELD_QUEUED_MESSAGE_RETURNED_TOAST,
    );
  }, [pendingProviderNotice]);

  const handleUseAutoInsteadOfProvider = useCallback(() => {
    handleDeclineProviderNotice();
    void handleConversationModelChange(getBestAutoModeForTier(subscriptionTier)).then((saved) => {
      if (!saved) toast.error('Could not save this conversation’s model. Try again.');
    });
  }, [handleConversationModelChange, handleDeclineProviderNotice, subscriptionTier]);

  useEffect(() => {
    if (!pendingByokHandoff) return;
    let cancelled = false;

    setIsBuildingHandoff(true);
    setHandoffError(null);

    buildWebLocalToByokPreview({
      sourceConversationId: pendingByokHandoff.sourceConversationId,
      candidates: pendingByokHandoff.candidates,
      selectedContextIds: selectedHandoffContextIds,
    })
      .then((preview) => {
        if (!cancelled) setHandoffPreview(preview);
      })
      .catch((error) => {
        if (!cancelled) {
          setHandoffPreview(null);
          setHandoffError(toUserMessage(error, 'Could not build the preview'));
        }
      })
      .finally(() => {
        if (!cancelled) setIsBuildingHandoff(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pendingByokHandoff, selectedHandoffContextIds]);

  const closeHandoffDialog = useCallback(() => {
    setPendingByokHandoff(null);
    setSelectedHandoffContextIds([]);
    setHandoffPreview(null);
    setHandoffError(null);
  }, []);

  const handleToggleHandoffContext = useCallback(
    (contextId: string) => {
      const candidate = pendingByokHandoff?.candidates.find((item) => item.id === contextId);
      if (!candidate || candidate.required) return;

      setSelectedHandoffContextIds((current) =>
        current.includes(contextId)
          ? current.filter((id) => id !== contextId)
          : [...current, contextId],
      );
    },
    [pendingByokHandoff],
  );

  const handleConfirmHandoff = useCallback(() => {
    setHandoffError(
      'Using your own key is not available on web. Nothing was sent. Your draft and attachments are unchanged.',
    );
  }, []);

  const handleNewChat = useCallback(() => {
    const failedHere = liveAttachmentUploadAttempt?.statuses.some(
      (status) => status.phase === 'failed',
    )
      ? liveAttachmentUploadAttempt
      : null;
    if (failedHere) keepCopiesAsRows(failedHere.files, failedHere.ownerConversationId);
    setAttachmentUploadAttempts((current) =>
      current.filter((attempt) => attempt.ownerConversationId !== displayedConversationId),
    );
    useChatStore.getState().setPendingTemporaryChat(null);
    setActiveConversation(null);
    setBareChatSessionId(null);
    setComposerPrefill(undefined);
    setComposerClearSignal((value) => value + 1);
    // A new chat has no artifacts, so leaving the panel open just showed an
    // empty "No artifacts yet" rail next to a fresh composer. Closed
    // imperatively rather than via useArtifactsStore: that hook subscribes to
    // the whole store, and this page would then re-render on every artifact
    // change for the sake of one setter.
    _sharedArtifactStore.getState().setPanelOpen(false);
    // Global "New chat" starts unscoped. Project-scoped new chats go through
    // the sidebar project row (/chat?projectId=...) or the composer picker.
    setActiveProject(null);
    startTransition(() => {
      leaveConversationForNewChat(routeConversationId ?? null);
      openNewChatUrl(surfaceRootHref);
    });
  }, [
    displayedConversationId,
    keepCopiesAsRows,
    leaveConversationForNewChat,
    liveAttachmentUploadAttempt,
    routeConversationId,
    setActiveConversation,
    setActiveProject,
    surfaceRootHref,
  ]);

  const handleOpenSearch = useCallback(() => {
    setSearchDialogOpen(true);
  }, []);

  const handleOpenShortcuts = useCallback(() => {
    setKeyboardShortcutsOpen(true);
  }, []);

  const handleFocusComposer = useCallback(() => {
    focusFollowUpComposer();
  }, []);

  useFocusFollowUp();

  const handleSelectSession = useCallback(
    (id: string) => {
      // The routeInitializedRef effect loads the conversation from the URL
      // param when the new route renders, avoiding a double-load here.
      router.push(surfaceConversationHref(id));
    },
    [router, surfaceConversationHref],
  );

  const handleDeleteSession = useCallback(
    (id: string) => {
      const conversation = conversations.find((c) => c.id === id);
      confirmDestructive({
        ...conversationDeleteConfirm(conversation?.title),
        onConfirm: async () => {
          const deleted = await runSessionRowAction('delete', () => deleteConversation(id));
          if (!deleted) return;
          if (id === displayedConversationId) {
            setBareChatSessionId(null);
            setActiveConversation(null);
            router.push(surfaceRootHref);
          }
        },
      });
    },
    [
      confirmDestructive,
      conversations,
      deleteConversation,
      displayedConversationId,
      router,
      setActiveConversation,
      surfaceRootHref,
    ],
  );

  const handleRenameSession = useCallback(
    (id: string, title: string) => {
      manualTitleEditsRef.current.set(id, (manualTitleEditsRef.current.get(id) ?? 0) + 1);
      return runSessionRowAction('rename', () => updateConversation(id, { title }));
    },
    [updateConversation],
  );

  const handleSaveConversationInstructions = useCallback(
    (instructions: string) =>
      displayedConversationId
        ? updateConversation(displayedConversationId, { instructions: instructions || null })
        : Promise.resolve(false),
    [displayedConversationId, updateConversation],
  );

  const handleMoveToProjectSession = useCallback(
    (sessionId: string, projectId: string | null) => {
      void runSessionRowAction('moveToProject', () => updateConversation(sessionId, { projectId }));
    },
    [updateConversation],
  );

  // ---------------------------------------------------------------------------
  // Project sidebar row handlers
  // ---------------------------------------------------------------------------

  /** Navigate to the project page (shows project conversations + settings). */
  const handleProjectOpen = useCallback(
    (projectId: string) => {
      router.push(projectHref(projectId));
    },
    [router],
  );

  const handleProjectNewChat = useCallback(
    (projectId: string) => {
      router.push(projectNewChatHref(projectId));
    },
    [router],
  );

  /**
   * Rename: opens the project settings dialog with that project selected,
   * which contains the rename input field.
   */
  const handleProjectRename = useCallback((projectId: string) => {
    setProjectSettingsId(projectId);
  }, []);

  const handleProjectShare = useCallback(
    (projectId: string) => router.push(projectShareHref(projectId)),
    [router],
  );

  /**
   * Project settings: open the settings dialog.
   */
  const handleProjectSettings = useCallback((projectId: string) => {
    setProjectSettingsId(projectId);
  }, []);

  /**
   * Pin/unpin: toggle the starred field on the project (starred is the pinned proxy).
   */
  const handleProjectPin = useCallback(
    (projectId: string) => {
      const project = storeProjects.find((p) => p.id === projectId);
      if (!project) return;
      void toggleProjectPin(project, (id, starred) => updateProjectInStore(id, { starred }));
    },
    [storeProjects, updateProjectInStore],
  );

  /**
   * Create project: open the inline CreateProjectDialog instead of navigating
   * to /projects. The modal posts to the API, merges into the project store,
   * then pushes the user directly to the new project page.
   */
  const handleProjectCreate = useCallback(() => {
    setCreateProjectFromComposer(false);
    setCreateProjectOpen(true);
  }, []);
  useEffect(() => subscribeNewProject(handleProjectCreate), [handleProjectCreate]);

  /**
   * Create project from the composer "Project or folder" picker: same dialog,
   * but on success the new project becomes the active chat scope instead of
   * navigating away to the project page (the user is mid-composition).
   */
  const handleComposerCreateProject = useCallback(() => {
    setCreateProjectFromComposer(true);
    setCreateProjectOpen(true);
  }, []);

  const handleProjectDelete = useCallback(
    (projectId: string) => {
      const project = storeProjects.find((p) => p.id === projectId);
      if (!project) return;
      confirmDestructive({
        ...projectDeleteConfirm(project.name),
        onConfirm: () =>
          deleteProjectOptimistically(project, removeProjectFromStore, (restored) =>
            setStoreProjects([...useProjectStore.getState().projects, restored]),
          ),
      });
    },
    [confirmDestructive, storeProjects, removeProjectFromStore, setStoreProjects],
  );

  // Project settings dialog derived data
  const projectForSettings = useMemo(
    () => (projectSettingsId ? storeProjects.find((p) => p.id === projectSettingsId) : null),
    [projectSettingsId, storeProjects],
  );

  // Composer "Project or folder" picker (new-chat composer only). Web offers
  // projects; the composer itself adds the local-folder action only on surfaces
  // with the working-directory capability (desktop), so this stays honest here.
  /**
   * Persist the "Temporary chat" privacy flag.
   *
   * `updateConversation` here is the network-backed hook action (PUT
   * /api/chat/conversations/:id). It returns false when the write fails so the
   * composer can say so instead of showing a privacy mode the database does
   * not have.
   */
  const { confirm: confirmKeepTemporaryChat, dialog: keepTemporaryChatDialog } = useConfirmAction();
  const handleSetTemporaryChat = useCallback(
    async (isTemporary: boolean): Promise<boolean> => {
      if (!displayedConversationId) return false;
      const conversationId = displayedConversationId;
      const keptMessages = isTemporary
        ? []
        : displayedMessages.filter(
            (message) =>
              (message.role === 'user' || message.role === 'assistant') &&
              !message.isStreaming &&
              isKeepableChatMessage(message),
          );
      if (keptMessages.length === 0) {
        return updateConversation(conversationId, { isTemporary });
      }
      const localTitle = useChatStore
        .getState()
        .conversations.find((conversation) => conversation.id === conversationId)?.title;
      return new Promise<boolean>((resolve) => {
        confirmKeepTemporaryChat({
          title: 'Save this chat?',
          description: `${describeKeptMessages(keptMessages.length)}, and any files you attached, will be kept in your history. From now on it follows your memory and data settings like any other chat.`,
          confirmLabel: 'Save chat',
          destructive: false,
          onCancel: () => resolve(true),
          onConfirm: async () => {
            try {
              await keepTemporaryChat({
                conversationId,
                title: localTitle && !AUTO_TITLE_PLACEHOLDERS.has(localTitle) ? localTitle : null,
                messages: keptMessages,
              });
              useChatStore.getState().updateConversation(conversationId, { isTemporary: false });
              toast.success('Chat saved to your history.');
            } catch (error) {
              toast.error(toUserMessage(error, 'This chat could not be saved.'));
            } finally {
              resolve(true);
            }
          },
        });
      });
    },
    [confirmKeepTemporaryChat, displayedConversationId, displayedMessages, updateConversation],
  );

  const composerProjectId = conversationProjectId ?? activeProjectId;
  const composerProjectPicker = useMemo(
    () => ({
      projects: unarchivedProjects(storeProjects, composerProjectId).map((p) => ({
        id: p.id,
        name: p.name,
      })),
      activeProjectId: composerProjectId,
      onSelectProject: setActiveProject,
      onCreateProject: handleComposerCreateProject,
    }),
    [storeProjects, composerProjectId, setActiveProject, handleComposerCreateProject],
  );

  useEffect(() => {
    if (!displayedConversationId) return;
    // The first exchange: the first user message and one reply after it. A
    // voice call may open with the assistant's greeting, so the user's first
    // message is not always the first row.
    const firstUserIndex = displayedMessages.findIndex((message) => message.role === 'user');
    if (firstUserIndex < 0 || displayedMessages.length !== firstUserIndex + 2) return;
    const conversationId = displayedConversationId;
    if (autoTitledConversationsRef.current.has(conversationId)) return;
    const convo = conversations.find((c) => c.id === conversationId);
    const provisionalTitle = provisionalTitlesRef.current.get(conversationId);
    if (!convo || (!AUTO_TITLE_PLACEHOLDERS.has(convo.title) && convo.title !== provisionalTitle)) {
      return;
    }
    const firstUser = displayedMessages[firstUserIndex];
    if (!firstUser) return;
    const placeholderTitle = convo.title === provisionalTitle ? NEW_CHAT_TITLE : convo.title;
    const titleStaysOnDevice =
      Boolean(convo.isTemporary) ||
      localModelSelection !== null ||
      conversationHoldsLocalTurns(displayedMessages);
    autoTitledConversationsRef.current.add(conversationId);
    const manualEditsAtStart = manualTitleEditsRef.current.get(conversationId) ?? 0;
    const ownerRenamed = () =>
      (manualTitleEditsRef.current.get(conversationId) ?? 0) !== manualEditsAtStart;

    void (async () => {
      let adopted: string | null = null;
      if (!titleStaysOnDevice) {
        for (const delayMs of SERVER_TITLE_READ_DELAYS_MS) {
          if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
          let serverTitle: string | null = null;
          try {
            const token = await getToken();
            if (!token) break;
            serverTitle = await fetchServerConversationTitle(conversationId, token);
          } catch {
            serverTitle = null;
          }
          if (!serverTitle || AUTO_TITLE_PLACEHOLDERS.has(serverTitle)) continue;
          if (serverTitle === adopted) continue;
          if (ownerRenamed()) return;
          useChatStore.getState().updateConversation(conversationId, { title: serverTitle });
          // The first non-placeholder read is the stage-1 truncation; the next distinct
          // one is the generated title, and nothing follows it.
          if (adopted) return;
          adopted = serverTitle;
        }
        if (adopted) return;
      }
      const fallback = clientFallbackTitle(firstUser.content);
      if (!fallback || fallback === placeholderTitle || ownerRenamed()) return;
      if (titleStaysOnDevice) {
        useChatStore.getState().updateConversation(conversationId, { title: fallback });
        return;
      }
      void updateConversation(conversationId, { title: fallback, expectedTitle: placeholderTitle });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    displayedMessages.length,
    displayedConversationId,
    conversations,
    localModelSelection,
    updateConversation,
    getToken,
  ]);

  const highlightTargetLoaded =
    highlightMessageId !== null &&
    displayedMessages.some((message) => message.id === highlightMessageId);
  // Scroll to and flash-highlight a message when navigated from global search results.
  // GlobalSearchDialog navigates to /chat/[sessionId]?highlightMessage=<msgId>.
  // We wait for messages to load before scrolling, then clear the param from the URL.
  useEffect(() => {
    if (!highlightMessageId || displayedMessages.length === 0) return;
    // Search indexes every persisted row, so a hit can land on a variant the
    // reader is not looking at and have no element to scroll to. Moving the
    // path onto it changes the leaf, which re-runs this effect with the message
    // mounted; for a message that is already visible this does nothing at all.
    revealMessage(highlightMessageId, displayedConversationId ?? undefined);
    // Remove the query param without adding a history entry.
    const clearJumpParams = () => {
      const url = new URL(window.location.href);
      url.searchParams.delete('highlightMessage');
      url.searchParams.delete('highlightQuery');
      router.replace(url.pathname + url.search);
    };
    const timers: ReturnType<typeof setTimeout>[] = [];
    const flash = (el: HTMLElement) => {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.style.transition = 'outline 0s, outline-color 0.3s';
      el.style.outline = '2px solid var(--chat-accent-primary)';
      el.style.borderRadius = '8px';
      timers.push(
        setTimeout(() => {
          el.style.outline = '2px solid transparent';
          timers.push(
            setTimeout(() => {
              el.style.outline = '';
              el.style.transition = '';
              el.style.borderRadius = '';
              clearJumpParams();
            }, 400),
          );
        }, 1800),
      );
    };
    // The transcript is virtualised: ChatMessageList scrolls an older row into
    // the window from `jumpToMessageId`, and only then does its element exist.
    // A freshly mounted row can still show its loading stand-in and then grow,
    // so the outline and the centring wait until the text is in and the row has
    // held its place for a frame. Past the budget it flashes anyway.
    let frame: number | null = null;
    let attempts = 0;
    let settleFrames = 0;
    let lastLayout: string | null = null;
    const look = () => {
      frame = null;
      const el = findHighlightableMessageElement(highlightMessageId);
      if (el) {
        const rect = el.getBoundingClientRect();
        const layout = `${rect.top}:${rect.height}`;
        const settled = !isMessageContentPending(el) && layout === lastLayout;
        lastLayout = layout;
        if (settled || settleFrames >= SEARCH_JUMP_SETTLE_MAX_FRAMES) {
          flash(el);
          return;
        }
        settleFrames += 1;
        frame = window.requestAnimationFrame(look);
        return;
      }
      attempts += 1;
      if (attempts < SEARCH_JUMP_MOUNT_MAX_FRAMES) {
        frame = window.requestAnimationFrame(look);
      } else if (highlightTargetLoaded) {
        clearJumpParams();
      }
    };
    look();
    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      for (const timer of timers) clearTimeout(timer);
    };
  }, [
    highlightMessageId,
    highlightTargetLoaded,
    displayedMessages.length,
    activeLeafId,
    displayedConversationId,
    revealMessage,
    router,
  ]);

  const notDeletedLabel = t('chat:messageActions.notDeleted', 'The message was not deleted');
  // The red line above the composer belongs to a failed answer, and its Retry
  // sends the turn again. An action on a message that did not happen says so here.
  const reportMessageActionFailure = useCallback(
    (title: string, messageId: string, error: unknown) => {
      showMessageActionFailure(
        messageId,
        title,
        toUserMessage(error, t('chat:messageActions.tryAgain', 'Try again.')),
      );
    },
    [t],
  );

  const deletePersistedMessages = useCallback(
    async (ids: string[], options: { missingIsDeleted?: boolean } = {}): Promise<boolean> => {
      if (!displayedConversationId || ids.length === 0) return false;
      const conversationId = displayedConversationId;
      const mutationIds = [...new Set(ids)];
      if (!tryAcquireImageTranscriptMutation(mutationIds)) {
        toast.error('Wait for this image turn to finish saving before deleting it.');
        return false;
      }

      try {
        const temporary = isTemporaryConversationById(
          useChatStore.getState().conversations,
          conversationId,
        );
        if (temporary) {
          // Temporary turns deliberately have no web_messages rows. Calling
          // the durable DELETE route would return "Message not found" and
          // leave an undismissable local card, so remove them locally only.
          mutationIds.forEach((messageId) =>
            deleteMessage(messageId, conversationId, { askedFor: true }),
          );
          removeImageTranscriptRecoveriesForMessages(mutationIds);
          return true;
        }

        const authToken = await getToken();
        if (!authToken) {
          reportMessageActionFailure(
            notDeletedLabel,
            mutationIds[0] ?? conversationId,
            new Error('Not authenticated'),
          );
          return false;
        }

        for (const messageId of mutationIds) {
          const leafId = await deleteConversationMessage({
            conversationId,
            messageId,
            authToken,
            ...(options.missingIsDeleted ? { missingIsDeleted: true } : {}),
          });
          // Delete from the conversation the row belongs
          // to; the loop awaits a network call per message and the user can
          // switch chats in between.
          deleteMessage(messageId, conversationId, { askedFor: true, serverLeafId: leafId });
        }
        removeImageTranscriptRecoveriesForMessages(mutationIds);
        return true;
      } catch (error) {
        reportMessageActionFailure(notDeletedLabel, mutationIds[0] ?? conversationId, error);
        return false;
      } finally {
        releaseImageTranscriptMutation(mutationIds);
      }
    },
    [
      deleteMessage,
      displayedConversationId,
      getToken,
      notDeletedLabel,
      releaseImageTranscriptMutation,
      removeImageTranscriptRecoveriesForMessages,
      reportMessageActionFailure,
      tryAcquireImageTranscriptMutation,
    ],
  );

  const deleteServerMessages = useCallback(
    async (conversationId: string, ids: string[]): Promise<void> => {
      if (ids.length === 0) return;
      const authToken = await getToken();
      if (!authToken) return;
      let failed = 0;
      for (const messageId of ids) {
        try {
          await deleteConversationMessage({ conversationId, messageId, authToken });
        } catch (error) {
          failed += 1;
          console.warn('[chat] Could not remove a replaced message from history:', error);
        }
      }
      if (failed > 0) {
        toast.error(
          'The replaced reply could not be removed from your history. It may reappear after a reload.',
        );
      }
    },
    [getToken],
  );

  const sendReplacingMessages = useCallback(
    async (
      rollbackIds: string[],
      send: (replacing: ReplacingTurn) => Promise<boolean>,
    ): Promise<boolean> => {
      const conversationId = displayedConversationId;
      if (!conversationId || rollbackIds.length === 0) {
        return send({ onTurnCommitted: () => {}, replacesMessageIds: [] });
      }
      const mutationIds = [...new Set(rollbackIds)];
      if (!tryAcquireImageTranscriptMutation(mutationIds)) {
        toast.error('Wait for this image turn to finish saving before replacing it.');
        return false;
      }
      const rowsBefore = selectConversationAllRows(conversationId)(useChatStore.getState());
      const leafBefore = selectActiveLeafId(conversationId)(useChatStore.getState());
      // The new question takes the place of the one it replaces. Read before the
      // rows go: afterwards the reader stands on another version, and a question
      // hung off that would send the version it belongs to along with it.
      const place = isUnbranchedThread(rowsBefore, leafBefore)
        ? {}
        : {
            userMessageParentId:
              stampLinearParents(rowsBefore, leafBefore).find((row) => row.id === mutationIds[0])
                ?.parentId ?? null,
          };
      // Fire the durable delete at commit, not at stream end, so a reload
      // mid-regeneration never shows the old rows next to the new user row.
      // Idempotent, because runReplacingSend also calls deleteServer on commit.
      let serverRowsDeleted = false;
      let serverDeletePromise: Promise<void> | undefined;
      const deleteReplacedServerRows = () => {
        if (serverRowsDeleted) return;
        serverRowsDeleted = true;
        serverDeletePromise = deleteServerMessages(conversationId, mutationIds);
      };
      setChatError(null, conversationId);
      try {
        const committed = await runReplacingSend(
          {
            // Snapshot and restore this conversation's rows only, so a
            // restore-on-failure cannot write over another conversation. Other
            // variants and the reader's place in the thread come back with them.
            snapshot: () => rowsBefore,
            removeLocal: (id) => deleteMessage(id, conversationId),
            restore: (messages) => {
              useChatStore.getState().setMessages(messages, conversationId);
              useChatStore.getState().setActiveLeaf(conversationId, leafBefore);
            },
            deleteServer: () => deleteReplacedServerRows(),
          },
          mutationIds,
          () =>
            send({
              onTurnCommitted: (replacedOnServer) => {
                for (const id of mutationIds) forgetUnsentQuestion(id);
                if (replacedOnServer) serverRowsDeleted = true;
                deleteReplacedServerRows();
              },
              replacesMessageIds: mutationIds,
              ...place,
            }),
        );
        await serverDeletePromise;
        // The turn it was to replace stands, so the red line's Retry would ask that one again,
        // without what this request carried.
        const failure = useChatStore.getState().error;
        const standing = selectConversationMessages(conversationId)(useChatStore.getState()).at(-1);
        if (
          !committed &&
          failure &&
          useChatStore.getState().activeConversationId === conversationId &&
          !isIncompleteTurn(standing)
        ) {
          setChatError(null, conversationId);
          toast.error(failure, { id: `message-action:${standing?.id ?? conversationId}` });
        }
        // The server may have replaced the rows before its answer was lost.
        if (!committed && !serverRowsDeleted) {
          void refreshOpenConversation(conversationId, mutationIds);
        }
        if (serverRowsDeleted) removeImageTranscriptRecoveriesForMessages(mutationIds);
        return committed;
      } finally {
        releaseImageTranscriptMutation(mutationIds);
      }
    },
    [
      displayedConversationId,
      deleteMessage,
      deleteServerMessages,
      refreshOpenConversation,
      releaseImageTranscriptMutation,
      removeImageTranscriptRecoveriesForMessages,
      setChatError,
      tryAcquireImageTranscriptMutation,
    ],
  );
  sendReplacingMessagesRef.current = sendReplacingMessages;

  const handleDeleteMessage = useCallback(
    (id: string) => {
      forgetUnsentQuestion(id);
      void deletePersistedMessages([id]);
    },
    [deletePersistedMessages],
  );

  const countVariantFollowers = useCallback(
    (messageId: string) => {
      const conversationId = displayedConversationId;
      if (!conversationId) return 0;
      const rows = selectConversationAllRows(conversationId)(useChatStore.getState());
      return Math.max(subtreeIds(rows, messageId).length - 1, 0);
    },
    [displayedConversationId],
  );

  const handleDeleteVariant = useCallback(
    (messageId: string) => {
      const conversationId = displayedConversationId;
      if (!conversationId) return;
      const rows = selectConversationAllRows(conversationId)(useChatStore.getState());
      const doomedIds = subtreeIds(rows, messageId);
      if (doomedIds.length === 0) return;
      if (!tryAcquireImageTranscriptMutation(doomedIds)) {
        toast.error('Wait for this image turn to finish saving before deleting it.');
        return;
      }
      void (async () => {
        try {
          if (isTemporaryConversationById(useChatStore.getState().conversations, conversationId)) {
            deleteMessageSubtree(messageId, resolveSurvivingLeaf(rows, messageId), conversationId);
            removeImageTranscriptRecoveriesForMessages(doomedIds);
            return;
          }
          for (const doomedId of doomedIds) forgetUnsentQuestion(doomedId);
          const authToken = await getToken();
          if (!authToken) {
            reportMessageActionFailure(notDeletedLabel, messageId, new Error('Not authenticated'));
            return;
          }
          const activeLeafMessageId = await deleteConversationMessage({
            conversationId,
            messageId,
            authToken,
            subtree: true,
          });
          deleteMessageSubtree(
            messageId,
            activeLeafMessageId === undefined
              ? resolveSurvivingLeaf(rows, messageId)
              : activeLeafMessageId,
            conversationId,
          );
          removeImageTranscriptRecoveriesForMessages(doomedIds);
          setChatError(null, conversationId);
        } catch (error) {
          reportMessageActionFailure(notDeletedLabel, messageId, error);
        } finally {
          releaseImageTranscriptMutation(doomedIds);
        }
      })();
    },
    [
      deleteMessageSubtree,
      displayedConversationId,
      getToken,
      notDeletedLabel,
      releaseImageTranscriptMutation,
      removeImageTranscriptRecoveriesForMessages,
      reportMessageActionFailure,
      setChatError,
      tryAcquireImageTranscriptMutation,
    ],
  );

  // Media paywall rows are durable so recovery survives reload/cross-device.
  // Dismissal must delete the server row too, or the card would reappear on
  // the next hydration.
  const handlePaywallDismiss = useCallback(
    (id: string) => {
      const conversationId = displayedConversationId;
      const message = conversationId
        ? selectConversationMessages(conversationId)(useChatStore.getState()).find(
            (candidate) => candidate.id === id,
          )
        : undefined;
      const isPersistedRefusal =
        message?.metadata?.toolType === 'image-generation' ||
        message?.metadata?.toolType === 'video-generation' ||
        message?.metadata?.paywall?.freeLimit !== undefined;
      if (isPersistedRefusal) {
        void savedMessageId(id).then((savedId) =>
          deletePersistedMessages([savedId], { missingIsDeleted: true }),
        );
        return;
      }
      // Legacy chat-stream quota cards are synthetic and have no server row.
      deleteMessage(id, conversationId ?? undefined);
    },
    [deleteMessage, deletePersistedMessages, displayedConversationId],
  );

  const handleTypingChange = useCallback((typing: boolean) => {
    setIsUserTyping(typing);
  }, []);

  const handlePinSession = useCallback(
    (id: string) => {
      const convo = conversations.find((c) => c.id === id);
      if (!convo) return;
      void runSessionRowAction(convo.isPinned ? 'unpin' : 'pin', () =>
        updateConversation(id, { pinned: !convo.isPinned }),
      );
    },
    [conversations, updateConversation],
  );

  const handleMarkUnreadSession = useCallback((id: string) => toggleUnread(id), [toggleUnread]);

  const handleArchiveSession = useCallback(
    (id: string) => {
      const convo = conversations.find((c) => c.id === id);
      if (!convo) return;
      void toggleConversationArchive(
        convo.isArchived ?? false,
        (archived, pinned) =>
          updateConversation(id, pinned === undefined ? { archived } : { archived, pinned }),
        () => openSettings('archived'),
        convo.isPinned ?? false,
      ).then((succeeded) => {
        if (!succeeded || convo.isArchived || id !== displayedConversationId) return;
        setBareChatSessionId(null);
        setActiveConversation(null);
        router.push(surfaceRootHref);
      });
    },
    [
      conversations,
      displayedConversationId,
      openSettings,
      router,
      setActiveConversation,
      surfaceRootHref,
      updateConversation,
    ],
  );

  const handleShareSession = useCallback(
    (id: string) => {
      if (id === displayedConversationId) {
        setShareDialogOpen(true);
      } else {
        router.push(conversationShareHref(id));
      }
    },
    [displayedConversationId, router],
  );

  const chatStatusInputRef = useRef<ChatStatusInput>({
    modelName: null,
    planTier: null,
    usage: null,
  });
  chatStatusInputRef.current = {
    modelName: localModelSelection?.name ?? selectedModel?.name ?? null,
    planTier: billingPolicyReady ? subscriptionTier : null,
    usage: managedUsageSummary,
  };
  const chatSlashActions = useMemo<ChatSlashActions>(() => {
    const persisted =
      displayedConversationId && displayedConversation && !temporaryChatActive
        ? displayedConversation
        : null;
    return {
      new: {
        run: () => {
          handleNewChat();
          return CHAT_SLASH_DONE;
        },
      },
      status: {
        run: () => ({ kind: 'status', lines: chatStatusLines(chatStatusInputRef.current) }),
      },
      ...(persisted
        ? {
            rename: {
              run: (title: string) => {
                if (!title) {
                  return { kind: 'notice', message: 'Type the new name after /rename.' };
                }
                void handleRenameSession(persisted.id, title);
                return CHAT_SLASH_DONE;
              },
            },
            archive: {
              ...(persisted.isArchived
                ? { description: 'Restore this chat from the archive' }
                : {}),
              run: () => {
                handleArchiveSession(persisted.id);
                return CHAT_SLASH_DONE;
              },
            },
            pin: {
              ...(persisted.isPinned ? { description: 'Unpin this chat' } : {}),
              run: () => {
                handlePinSession(persisted.id);
                return CHAT_SLASH_DONE;
              },
            },
            ...(hasMessages
              ? {
                  share: {
                    run: () => {
                      setShareDialogOpen(true);
                      return CHAT_SLASH_DONE;
                    },
                  },
                }
              : {}),
          }
        : {}),
    };
  }, [
    displayedConversationId,
    displayedConversation,
    temporaryChatActive,
    hasMessages,
    handleNewChat,
    handleRenameSession,
    handleArchiveSession,
    handlePinSession,
  ]);

  const planMessageEdit = useCallback(
    (id: string): { message: Message; plan: PendingEditRollback } | null => {
      if (!displayedConversationId || isStreaming) return null;
      if (isImageTranscriptMutationInFlight(id)) {
        toast.error('Wait for this image turn to finish saving before editing it.');
        return null;
      }
      const idx = displayedMessages.findIndex((m) => m.id === id);
      const msg = idx >= 0 ? displayedMessages[idx] : undefined;
      if (!msg || msg.role !== 'user') return null;
      if (isTrialExhausted) {
        handleOpenUpgradeDialog();
        return null;
      }
      const plan = planEditRollback(displayedMessages, id, displayedConversationId);
      if (!plan) return null;
      return { message: msg, plan };
    },
    [
      displayedConversationId,
      displayedMessages,
      isImageTranscriptMutationInFlight,
      isStreaming,
      isTrialExhausted,
      handleOpenUpgradeDialog,
    ],
  );

  /**
   * Fallback Edit action, and the flag ChatMessageList reads to decide whether
   * the Edit item renders at all. With the inline-edit provider mounted (it is,
   * below) MessageBubble routes the click through `beginEdit` instead and this
   * never fires; a surface WITHOUT the provider still gets the original
   * composer-prefill behaviour rather than a dead menu item.
   *
   * DATA-LOSS FIX: stash the rollback, delete nothing. The original transcript
   * stays intact while the user edits; sendContent performs the deletion only
   * when (and if) they resubmit.
   */
  const handleEditMessage = useCallback(
    (id: string) => {
      const planned = planMessageEdit(id);
      if (!planned) return;
      pendingEditRollbackRef.current = planned.plan;
      setComposerPrefill(planned.message.content);
    },
    [planMessageEdit],
  );

  /**
   * The destructive half of an inline edit, run only after the reader has
   * agreed to lose the messages below the one being replaced.
   */
  const runSubmitEdit = useCallback(
    (
      id: string,
      next: string,
      planned: NonNullable<ReturnType<typeof planMessageEdit>>,
      conversationId: string,
    ) => {
      // Same trust boundary as handleSend / handleRegenerateMessage: an edited
      // resend replays the whole on-device transcript under `activeModelId`,
      // so it must refuse rather than silently cross Local → BYOK.
      const boundaryRefusal = resolveRegenerateBoundaryRefusal({
        conversation: displayedConversation,
        messages: displayedMessages,
        targetModelId: activeModelId,
      });
      if (boundaryRefusal) {
        setChatError(boundaryRefusal, conversationId);
        return;
      }
      const editedIndex = displayedMessages.findIndex((m) => m.id === id);
      const followingAssistant =
        editedIndex >= 0
          ? displayedMessages.slice(editedIndex + 1).find((m) => m.role === 'assistant')
          : undefined;
      const replayDecision = getRegenerateReplayDecision({
        userMetadata: planned.message.metadata,
        assistantMetadata: followingAssistant?.metadata,
      });
      if (!replayDecision.ok) {
        setChatError(replayDecision.message, conversationId);
        return;
      }
      const mcpReplay = replayMcpContext(planned.message.metadata?.mcpContext);
      if (!mcpReplay.ok) {
        setChatError(mcpReplay.message, conversationId);
        return;
      }
      const replayOptions = {
        ...replayToSendOptions(replayDecision.replay),
        workMode: replayDecision.replay?.workMode ?? CLOUD_WORK_MODE_AUTO,
        ...freeModelHandoffReplay(planned.message.metadata),
        localReference: planned.message.metadata?.localReference,
        ...(mcpReplay.mcpContext ? { mcpContext: mcpReplay.mcpContext } : {}),
      };

      if (variantsEnabled) {
        useChatStore.getState().ensureLocalThreadParents(conversationId);
        const editedRow = selectConversationAllRows(conversationId)(useChatStore.getState()).find(
          (row) => row.id === id,
        );
        // A row that vanished between opening the editor and saving has no
        // lineage to copy, and null here would silently mean "root sibling".
        if (!editedRow) return;
        const editedParentId = editedRow.parentId ?? null;
        const revisedId = crypto.randomUUID();
        noteCorrectedQuestion(revisedId, id);
        setVariantAnchorMessageId(null);
        void sendMessage(next, {
          model: activeModelId,
          conversationId,
          userMessageId: revisedId,
          attachments: planned.message.attachments,
          ...replayOptions,
          userMessageParentId: editedParentId,
        }).then((sent) => {
          const shown = selectConversationAllRows(conversationId)(useChatStore.getState()).some(
            (row) => row.id === revisedId,
          );
          if (!sent && !shown) parkUnsentDraft(conversationId, next);
        });
        return;
      }

      void sendReplacingMessages(planned.plan.rollbackIds, (replacing) =>
        sendMessage(next, {
          model: activeModelId,
          conversationId,
          attachments: planned.message.attachments,
          ...replayOptions,
          ...replacing,
        }),
      ).then((sent) => {
        if (!sent) parkUnsentDraft(conversationId, next);
      });
    },

    [
      activeModelId,
      displayedConversation,
      displayedMessages,
      sendReplacingMessages,
      sendMessage,
      setChatError,
      variantsEnabled,
    ],
  );

  /**
   * Inline edit, wired to the bubble instead of the composer.
   *
   * `beginEdit` runs the guards and answers whether the editor may open.
   * `submitEdit` resubmits the revised text as a SIBLING of the original, so
   * both versions and both replies stay reachable through the pager. With
   * variants off it falls back to the data-loss-safe replacement Regenerate used
   * (`sendReplacingMessages` deletes the replaced server rows only once the new
   * turn is durable). Both keep the same two refusals: a Local → BYOK boundary
   * crossing, and a turn whose recorded send options cannot be replayed.
   */
  const messageInlineEditHandlers = useMemo<MessageInlineEditController>(
    () => ({
      beginEdit: (id) => planMessageEdit(id) !== null,
      submitEdit: (id, content) => {
        const next = content.trim();
        if (!next) return;
        const planned = planMessageEdit(id);
        if (!planned) return;
        const conversationId = displayedConversationId;
        if (!conversationId) return;
        const discarded = variantsEnabled ? 0 : planned.plan.rollbackIds.length - 1;
        if (discarded > 0) {
          confirmDestructive({
            title: 'Replace this message?',
            description: translateUiPlural('chat', 'counts.discardedReplies', discarded, {
              one: 'The reply below it is deleted and cannot be recovered.',
              other: 'The {{count}} messages below it are deleted and cannot be recovered.',
            }),
            confirmLabel: 'Replace',
            onConfirm: () => runSubmitEdit(id, next, planned, conversationId),
          });
          return;
        }
        runSubmitEdit(id, next, planned, conversationId);
      },
    }),
    // `runSubmitEdit` is the one that closes over the model, the transcript and
    // the two send paths, so naming those here as well only re-created this
    // controller for changes it does not read.
    [confirmDestructive, displayedConversationId, planMessageEdit, runSubmitEdit, variantsEnabled],
  );

  const messageInlineEditHandlersRef = useRef(messageInlineEditHandlers);
  messageInlineEditHandlersRef.current = messageInlineEditHandlers;
  const [requestedEditMessageId, setRequestedEditMessageId] = useState<string | null>(null);
  const clearEditRequest = useCallback(() => setRequestedEditMessageId(null), []);
  const [editDrafts] = useState(() => new Map<string, string>());
  const messageInlineEdit = useMemo<MessageInlineEditController>(
    () => ({
      beginEdit: (id) => messageInlineEditHandlersRef.current.beginEdit(id),
      submitEdit: (id, content) => messageInlineEditHandlersRef.current.submitEdit(id, content),
      requestedEditMessageId,
      onEditRequestHandled: clearEditRequest,
      editPaused: isStreaming,
      editDrafts,
    }),
    [clearEditRequest, editDrafts, isStreaming, requestedEditMessageId],
  );

  const editLastUserMessage = useCallback(() => {
    for (let index = displayedMessages.length - 1; index >= 0; index -= 1) {
      const candidate = displayedMessages[index];
      if (candidate?.role === 'user') {
        setRequestedEditMessageId(candidate.id);
        return;
      }
    }
  }, [displayedMessages]);

  // A failed turn leaves the user's message trailing with no reply. The error
  // banner offers to resend it, so recovering does not mean hunting for the
  // regenerate action on a message whose reply never arrived.
  const retryableTurnId = useMemo(
    () => retryableUserMessageId(displayedMessages, isStreaming),
    [displayedMessages, isStreaming],
  );

  const retryableCardResumeMessageId = useMemo(() => {
    const last = displayedMessages[displayedMessages.length - 1];
    if (
      !isStreaming &&
      last?.role === 'assistant' &&
      last.error &&
      last.metadata?.interactiveCards?.some(interactiveCardNeedsResume)
    ) {
      return last.id;
    }
    return null;
  }, [displayedMessages, isStreaming]);

  const handleRegenerateMessage = useCallback(
    async (id: string, modelOverride?: string) => {
      if (!displayedConversationId || isStreaming) return;
      const targetModelId = modelOverride ?? activeModelId;
      const targetMsg = displayedMessages.find((m) => m.id === id);
      if (
        targetMsg?.role === 'assistant' &&
        targetMsg.error &&
        targetMsg.metadata?.interactiveCards?.some(interactiveCardNeedsResume)
      ) {
        await resumeInteractiveCardTurn(id, { force: true });
        return;
      }
      // A dropped turn leaves the user message trailing with no assistant reply
      // to regenerate. Retry resends that user turn: roll back from it inclusive
      // so the resend replaces it rather than duplicating it.
      const userRetryIndex =
        targetMsg?.role === 'user' ? displayedMessages.findIndex((m) => m.id === id) : -1;
      // Roll back from the user turn being regenerated (inclusive) so re-sending
      // the user content replaces it instead of creating a duplicate user
      // message. planRegenerateRollback resolves the preceding user message.
      const plan =
        userRetryIndex >= 0
          ? {
              userIndex: userRetryIndex,
              rollbackIds: displayedMessages.slice(userRetryIndex).map((m) => m.id),
            }
          : planRegenerateRollback(displayedMessages, id);
      const userMsg = plan ? displayedMessages[plan.userIndex] : undefined;
      if (!plan || !userMsg) {
        toast.error(REGENERATE_NEEDS_QUESTION_MESSAGE);
        return;
      }
      const assistantMsg = userRetryIndex >= 0 ? undefined : targetMsg;
      if (isTrialExhausted) {
        handleOpenUpgradeDialog();
        return;
      }
      const replayDecision = getRegenerateReplayDecision({
        userMetadata: userMsg.metadata,
        assistantMetadata: assistantMsg?.metadata,
      });
      if (!replayDecision.ok) {
        setChatError(replayDecision.message, displayedConversationId);
        return;
      }
      // Same trust boundary as `handleSend`, reached by a different control:
      // Regenerate resends the whole on-device transcript under
      // `targetModelId`, so a user who switched to a BYOK model and pressed
      // Regenerate would cross Local → BYOK with no ceremony. Fails closed with
      // a visible reason (see resolveRegenerateBoundaryRefusal for why this
      // path refuses instead of forking).
      const boundaryRefusal = resolveRegenerateBoundaryRefusal({
        conversation: displayedConversation,
        messages: displayedMessages,
        targetModelId,
      });
      if (boundaryRefusal) {
        setChatError(boundaryRefusal, displayedConversationId);
        return;
      }

      const mcpReplay = replayMcpContext(userMsg.metadata?.mcpContext);
      if (!mcpReplay.ok) {
        setChatError(mcpReplay.message, displayedConversationId);
        return;
      }
      const replayOptions = {
        ...replayToSendOptions(replayDecision.replay),
        workMode: replayDecision.replay?.workMode ?? CLOUD_WORK_MODE_AUTO,
        ...freeModelHandoffReplay(userMsg.metadata),
        localReference: userMsg.metadata?.localReference,
        ...(mcpReplay.mcpContext ? { mcpContext: mcpReplay.mcpContext } : {}),
      };

      if (userRetryIndex >= 0 && !conversations.some((c) => c.id === displayedConversationId)) {
        const conversationId = displayedConversationId;
        const shouldActivate = captureStillHere();
        const temporary = resolveNewChatTemporary(
          useChatStore.getState().pendingTemporaryChat,
          useSettingsStore.getState().newChatsTemporary,
          activeProjectId,
        );
        deleteMessage(userMsg.id, conversationId);
        await sendMessage(userMsg.content, {
          model: targetModelId,
          conversationId,
          userMessageId: userMsg.id,
          startsTemporaryChat: temporary,
          attachments: userMsg.attachments,
          ...replayOptions,
          ensureConversationId: async () => {
            const created = await createConversation(
              NEW_CHAT_TITLE,
              savedModelForNewChat(targetModelId),
              activeProjectId,
              { shouldActivate, deferActivation: true },
            );
            if (!created) return null;
            adoptSavedConversation(conversationId, created.id, shouldActivate);
            return created.id;
          },
        });
        return;
      }

      // The answer that is already here stays: the new one becomes a sibling
      // under the same question, and the pager is how the reader gets back to
      // it. Nothing is deleted, so nothing needs confirming and there is no
      // rollback to plan. A failed stream restores the leaf instead (see
      // handleStreamError's variantRestore).
      if (variantsEnabled) {
        setVariantAnchorMessageId(null);
        await sendMessage(userMsg.content, {
          model: targetModelId,
          conversationId: displayedConversationId,
          attachments: userMsg.attachments,
          ...replayOptions,
          regenerateParentMessageId: userMsg.id,
        });
        return;
      }

      const replaceTurn = () =>
        sendReplacingMessages(plan.rollbackIds, (replacing) =>
          sendMessage(userMsg.content, {
            model: targetModelId,
            conversationId: displayedConversationId,
            attachments: userMsg.attachments,
            ...replayOptions,
            ...replacing,
          }),
        );
      const discarded = userRetryIndex >= 0 ? plan.rollbackIds.length - 1 : 0;
      if (discarded > 0) {
        confirmDestructive({
          title: 'Retry this message?',
          description: translateUiPlural('chat', 'counts.discardedReplies', discarded, {
            one: 'The reply below it is deleted and cannot be recovered.',
            other: 'The {{count}} messages below it are deleted and cannot be recovered.',
          }),
          confirmLabel: 'Retry',
          onConfirm: () => void replaceTurn(),
        });
        return;
      }
      await replaceTurn();
    },
    [
      confirmDestructive,
      displayedConversation,
      displayedConversationId,
      displayedMessages,
      isStreaming,
      sendReplacingMessages,
      sendMessage,
      activeModelId,
      activeProjectId,
      conversations,
      createConversation,
      adoptSavedConversation,
      captureStillHere,
      deleteMessage,
      isTrialExhausted,
      handleOpenUpgradeDialog,
      setChatError,
      variantsEnabled,
      resumeInteractiveCardTurn,
    ],
  );

  const regenerateModelOptions = useMemo(
    () =>
      selectableRegenerateModelOptions(
        availableModels,
        isWebsiteFreeTrial,
        freeModelPromotion?.modelId ?? null,
      ),
    [availableModels, freeModelPromotion?.modelId, isWebsiteFreeTrial],
  );

  const handleRegenerateWithModel = useCallback(
    async (id: string, modelId: string) => {
      const targetModelId = resolveSelectableModelId(modelId);
      const limitCard = displayedMessages.find((message) => message.id === id)?.metadata?.paywall;
      if (limitCard && !(await handleConversationModelChange(targetModelId))) return;
      await handleRegenerateMessage(id, targetModelId);
    },
    [displayedMessages, handleConversationModelChange, handleRegenerateMessage],
  );

  const lastAssistantMessage = useMemo(
    () => [...displayedMessages].reverse().find((m) => m.role === 'assistant'),
    [displayedMessages],
  );

  const handleCopyLastMessage = useCallback(async () => {
    const content = lastAssistantMessage?.content?.trim();
    if (!content) return;
    const copied = await safeClipboard.writeText(content);
    if (copied) toastCopied();
    else toast.error('Could not copy to clipboard');
  }, [lastAssistantMessage]);

  const handleRegenerateLastMessage = useCallback(() => {
    if (!lastAssistantMessage) return;
    void handleRegenerateMessage(lastAssistantMessage.id);
  }, [lastAssistantMessage, handleRegenerateMessage]);

  const continueAfterConnect = useCallback(
    (messageId: string) => void handleRegenerateMessage(messageId),
    [handleRegenerateMessage],
  );
  useConnectIntentContinuation({
    conversationId: displayedConversationId ?? null,
    messages: displayedMessages,
    isStreaming,
    regenerate: continueAfterConnect,
  });

  const canUseVoice = useCapability('canUseVoice');
  const canUseAgiWorkHome = useCapability('canUseAgiWork');
  const voiceProviderMode = getProviderModeForModel(activeModelId);
  const voiceManaged =
    localModelSelection === null &&
    !conversationHoldsLocalTurns(displayedMessages) &&
    (voiceProviderMode === 'ManagedGateway' || voiceProviderMode === 'ManagedNative');

  const handleSelectModel = useCallback(() => {
    openModelPicker();
  }, []);

  const handleToggleVoice = useCallback(() => {
    if (isVoiceSessionActive(useVoiceSessionStore.getState().session.status)) {
      exitVoiceSession();
      return;
    }
    if (canUseVoice && voiceManaged && !isStreaming) enterVoiceSession();
  }, [canUseVoice, isStreaming, voiceManaged]);

  const handleSetCustomInstructions = useCallback(() => {
    openSettings('personalization');
  }, [openSettings]);

  const handleCopyLastCodeBlock = useCallback(async () => {
    for (const message of [...displayedMessages].reverse()) {
      if (message.role !== 'assistant') continue;
      const block = extractCodeBlocks(message.content ?? '').at(-1);
      if (!block) continue;
      const copied = await safeClipboard.writeText(block.content);
      if (copied) toastCopied();
      else toast.error('Could not copy to clipboard');
      return;
    }
    toast.error('No code block to copy');
  }, [displayedMessages]);

  const handleDeleteCurrentConversation = useCallback(() => {
    if (displayedConversationId) handleDeleteSession(displayedConversationId);
  }, [displayedConversationId, handleDeleteSession]);

  // Every binding the shortcuts dialog documents is claimed here; an omitted
  // handler leaves the key unclaimed and the browser default fires instead
  // (⌘⇧C opens the DevTools inspector).
  useKeyboardShortcuts({
    onNewChat: handleNewChat,
    onToggleSidebar: handleToggleSidebar,
    onSearch: handleOpenSearch,
    onShowShortcuts: handleOpenShortcuts,
    onFocusComposer: handleFocusComposer,
    onCopyLastMessage: handleCopyLastMessage,
    onRegenerateLastMessage: handleRegenerateLastMessage,
    onToggleArtifacts: () => toggleSecondaryPanel('artifacts'),
    onSelectModel: handleSelectModel,
    onToggleVoice: handleToggleVoice,
    onSetCustomInstructions: handleSetCustomInstructions,
    onCopyLastCodeBlock: handleCopyLastCodeBlock,
    onDeleteConversation: handleDeleteCurrentConversation,
  });

  const [retryingResearchMessageId, setRetryingResearchMessageId] = useState<string | null>(null);
  const handleRetryResearch = useCallback(
    async (id: string, guidance?: string): Promise<boolean> => {
      if (!displayedConversationId) return false;
      const assistantMsg = displayedMessages.find((m) => m.id === id);
      const research = assistantMsg?.metadata?.research;
      // Only an ended, unsuccessful run is retryable; anything else has no
      // Retry control rendered and must not be startable from here either.
      if (
        !research ||
        (research.phase !== 'error' &&
          research.phase !== 'interrupted' &&
          research.phase !== 'paused')
      ) {
        return false;
      }
      if (isStreaming) {
        toast.error(RESEARCH_RESUME_WHILE_STREAMING_MESSAGE, { id: RESEARCH_RESUME_TOAST_ID });
        return false;
      }
      const plan = planRegenerateRollback(displayedMessages, id);
      const userMsg = plan ? displayedMessages[plan.userIndex] : undefined;
      if (!plan || !userMsg) {
        toast.error(RESEARCH_RESUME_UNAVAILABLE_MESSAGE, { id: RESEARCH_RESUME_TOAST_ID });
        return false;
      }
      if (isTrialExhausted) {
        handleOpenUpgradeDialog();
        return false;
      }
      const boundaryRefusal = resolveRegenerateBoundaryRefusal({
        conversation: displayedConversation,
        messages: displayedMessages,
        targetModelId: activeModelId,
      });
      if (boundaryRefusal) {
        setChatError(boundaryRefusal, displayedConversationId);
        return false;
      }

      const run = async (): Promise<boolean> => {
        setRetryingResearchMessageId(id);
        try {
          return await sendReplacingMessages(plan.rollbackIds, (replacing) =>
            sendMessage(userMsg.content, {
              model: activeModelId,
              conversationId: displayedConversationId,
              attachments: userMsg.attachments,
              research: true,
              researchResume: {
                sources: researchResumeSources(
                  research.sourcesForRetry,
                  assistantMsg?.metadata?.searchResults,
                ),
                steps: completedResearchSteps(research.steps),
                // Steps the failed run never reached are already approved, so the
                // retry resumes them instead of asking for the same plan twice.
                approvedSteps: approvedResearchSteps(research.steps),
                ...(research.runConfig ? { deliverable: research.runConfig.deliverable } : {}),
                ...(guidance ? { guidance } : {}),
                ...(research.runId ? { runId: research.runId } : {}),
              },
              ...(research.runConfig ? { researchSources: research.runConfig.sources } : {}),
              ...replacing,
            }),
          );
        } finally {
          setRetryingResearchMessageId(null);
        }
      };

      const confirmation = researchReplayConfirmation(displayedMessages, id);
      if (confirmation) {
        return new Promise<boolean>((resolve) => {
          confirmDestructive({
            ...confirmation,
            destructive: true,
            onConfirm: async () => {
              let resumed = false;
              try {
                resumed = await run();
              } finally {
                resolve(resumed);
              }
            },
            onCancel: () => resolve(false),
          });
        });
      }
      return run();
    },
    [
      activeModelId,
      confirmDestructive,
      displayedConversation,
      displayedConversationId,
      displayedMessages,
      handleOpenUpgradeDialog,
      isStreaming,
      isTrialExhausted,
      sendMessage,
      sendReplacingMessages,
      setChatError,
    ],
  );

  const pauseResearchRun = useCallback(
    async (id: string): Promise<boolean> => {
      const runId = displayedMessages.find((m) => m.id === id)?.metadata?.cloudAgentRun?.runId;
      if (!runId) {
        toast.error('This research cannot be paused. Stop it instead to keep what it found.');
        return false;
      }
      try {
        await createManagedCloudAgentRunClient({
          getAuthToken: getToken,
          decorateMutationHeaders: addCsrfHeaders,
        }).pauseRun(runId);
        return true;
      } catch {
        toast.error('Could not pause this research. It is still running.');
        return false;
      }
    },
    [displayedMessages, getToken],
  );

  const researchSteerIdsRef = useRef(new Map<string, string[]>());

  const steerResearchRun = useCallback(
    async (id: string, guidance: string): Promise<boolean> => {
      const runId = displayedMessages.find((m) => m.id === id)?.metadata?.cloudAgentRun?.runId;
      if (!runId) {
        toast.error('This research cannot take guidance now. Pause it and resume with your note.');
        return false;
      }
      try {
        const { steer } = await createManagedCloudAgentRunClient({
          getAuthToken: getToken,
          decorateMutationHeaders: addCsrfHeaders,
        }).steerRun(runId, guidance);
        researchSteerIdsRef.current.set(id, [
          ...(researchSteerIdsRef.current.get(id) ?? []),
          steer.id,
        ]);
        return true;
      } catch (error) {
        toast.error(
          toUserMessage(error, 'Could not send your guidance. The research is still running.'),
        );
        return false;
      }
    },
    [displayedMessages, getToken],
  );

  const handleSubmitPrompt = useCallback(
    (prompt: string) => {
      handleSend(prompt);
    },
    [handleSend],
  );

  const handleArtifactEditRequest = useCallback(
    (prompt: string) => {
      const outcome = handleSend(prompt);
      return outcome !== false && outcome !== SEND_GUARD_BLOCKED;
    },
    [handleSend],
  );

  const sendResearchGuidanceAsMessage = useCallback(
    async (id: string, guidance: string): Promise<boolean> => {
      const runId = displayedMessages.find((m) => m.id === id)?.metadata?.cloudAgentRun?.runId;
      const steerIds = researchSteerIdsRef.current.get(id) ?? [];
      if (runId && steerIds.length > 0) {
        const client = createManagedCloudAgentRunClient({
          getAuthToken: getToken,
          decorateMutationHeaders: addCsrfHeaders,
        });
        try {
          for (const steerId of steerIds) {
            await client.withdrawSteer(runId, steerId).catch((error: unknown) => {
              if (error instanceof ManagedCloudAgentRunHttpError && error.status === 404) return;
              throw error;
            });
          }
        } catch (error) {
          toast.error(toUserMessage(error, 'Your guidance was not sent. Try again.'));
          return false;
        }
        researchSteerIdsRef.current.delete(id);
      }
      const outcome = handleSend(guidance);
      return outcome !== false && outcome !== SEND_GUARD_BLOCKED;
    },
    [displayedMessages, getToken, handleSend],
  );

  const handleResearchRunAction = useCallback<ResearchRunActionHandler>(
    async (id, action) => {
      if (action.kind === 'pause') return pauseResearchRun(id);
      if (action.kind === 'steer') return steerResearchRun(id, action.guidance);
      if (action.kind === 'sendAsNew') return sendResearchGuidanceAsMessage(id, action.guidance);
      return handleRetryResearch(id, action.guidance);
    },
    [handleRetryResearch, pauseResearchRun, sendResearchGuidanceAsMessage, steerResearchRun],
  );

  const {
    connectedIds: researchConnectedIds,
    sources: researchConnectorKinds,
    customNames: researchConnectorNames,
    toolConnectorIds: researchToolConnectorIds,
  } = useConnectors();
  const researchDisabledConnectorIds = useChatStore((s) =>
    displayedConversationId
      ? s.disabledConnectorIdsByConversation[displayedConversationId]
      : undefined,
  );
  const conversationTitle = displayedConversation?.title ?? null;
  const projectAnswerSave = useMemo<ProjectAnswerSave | null>(() => {
    if (!conversationProject) return null;
    if (conversationProject.isOrgShared === true && conversationProject.sharedAccess !== 'write') {
      return null;
    }
    return {
      projectName: conversationProject.name,
      save: async ({ messageId, content }) => {
        const file = new File([content], projectAnswerFileName(conversationTitle, messageId), {
          type: 'text/markdown',
        });
        await uploadProjectKnowledgeFile({
          projectId: conversationProject.id,
          file,
          onNotice: (notice) => toast.info(notice),
        });
      },
    };
  }, [conversationProject, conversationTitle]);

  /** Saves what a shown answer carries after a change made here, in a chat the server keeps. */
  const saveAnswerMetadata = useCallback(
    async (
      answer: Message,
      metadata: MessageMetadata,
      onFailure: (error: unknown) => void,
    ): Promise<void> => {
      if (
        !displayedConversationId ||
        displayedConversation?.isTemporary === true ||
        conversationHoldsLocalTurns(displayedMessages) ||
        displayedMessages.some(
          (message) =>
            message.metadata?.privacyMode === 'byok' ||
            message.metadata?.providerMode === 'DirectByok' ||
            message.metadata?.providerMode === 'Local',
        )
      ) {
        return;
      }
      const session = captureSessionSnapshot();
      const authority = session ? createRequestAuthority(session) : null;
      try {
        if (!authority) throw new Error('Sign in again to save this change.');
        await saveMessageToDb(
          displayedConversationId,
          {
            id: answer.id,
            role: answer.role,
            content: answer.content,
            model: answer.model,
            parentId: answer.parentId,
            metadata,
          },
          Object.assign(() => authority.getToken(), { authority }),
        );
      } catch (error) {
        if (authority && !authority.isCurrent()) return;
        onFailure(error);
      } finally {
        authority?.retire();
      }
    },
    [captureSessionSnapshot, displayedConversation, displayedConversationId, displayedMessages],
  );

  const runOfferedResearch = useCallback(
    async (id: string): Promise<boolean> => {
      if (!displayedConversationId || isStreaming) return false;
      const index = displayedMessages.findIndex((message) => message.id === id);
      const askedOf = displayedMessages
        .slice(0, Math.max(0, index))
        .reverse()
        .find((message) => message.role === 'user');
      if (!askedOf) return false;
      const readAnswer = () =>
        selectConversationAllRows(displayedConversationId)(useChatStore.getState()).find(
          (message) => message.id === id,
        );
      const setOffer = (researchOffer: boolean) => {
        const shown = readAnswer();
        if (!shown) return;
        updateMessage(
          id,
          { metadata: { ...shown.metadata, researchOffer } },
          displayedConversationId,
        );
      };
      setOffer(false);
      const sent = await sendMessage(askedOf.content, {
        model: activeModelId,
        conversationId: displayedConversationId,
        research: true,
        onTurnCommitted: () => {
          const answer = readAnswer();
          if (!answer) return;
          // Left as it was saved, a reload would offer the research again under its answer.
          void saveAnswerMetadata(answer, { ...answer.metadata, researchOffer: false }, (error) =>
            console.warn('[research] The used offer could not be saved.', error),
          );
        },
      });
      if (!sent) setOffer(true);
      return sent;
    },
    [
      activeModelId,
      displayedConversationId,
      displayedMessages,
      isStreaming,
      saveAnswerMetadata,
      sendMessage,
      updateMessage,
    ],
  );

  const latestDisplayedMessageId = displayedMessages[displayedMessages.length - 1]?.id ?? null;
  const researchRunControls = useMemo<ResearchRunControls>(
    () => ({
      act: handleResearchRunAction,
      latestMessageId: latestDisplayedMessageId,
      runOffered: runOfferedResearch,
      connectorOptions: Array.from(researchConnectedIds)
        .map((id) => ({
          connectorId: researchToolConnectorIds[id] ?? id,
          label:
            researchConnectorKinds[id] === 'custom'
              ? (researchConnectorNames[id] ?? id)
              : (CONNECTORS.find((connector) => connector.id === id)?.name ?? id),
        }))
        .filter((option) => !researchDisabledConnectorIds?.includes(option.connectorId))
        .sort((a, b) => a.label.localeCompare(b.label)),
    }),
    [
      handleResearchRunAction,
      latestDisplayedMessageId,
      runOfferedResearch,
      researchConnectedIds,
      researchConnectorKinds,
      researchConnectorNames,
      researchDisabledConnectorIds,
      researchToolConnectorIds,
    ],
  );

  /**
   * Send a follow-up question about a saved research report as an ordinary
   * turn: same send path, same metering. The question alone is the person's
   * message; a report from another chat travels with it, as a file or, for a
   * model on this device, as text it reads.
   */
  const handleResearchFollowUp = useCallback<ResearchFollowUpHandler>(
    (question, report) => {
      const { attachments, localReference } = researchFollowUp(report, displayedMessages, {
        localModel: localModelSelection !== null,
      });
      const outcome = handleSend(
        question,
        attachments,
        undefined,
        localReference ? { localReference } : undefined,
      );
      if (outcome === false || outcome === SEND_GUARD_BLOCKED) setComposerPrefill(question);
    },
    [displayedMessages, handleSend, localModelSelection],
  );

  const handleResearchRunAgain = useCallback(
    (query: string) => {
      handleSend(query, undefined, undefined, { researchEnabled: true });
    },
    [handleSend],
  );

  const handleResearchPlanDecision = useCallback(
    async (id: string, decision: ResearchPlanDecision, options?: ResearchPlanOptions) => {
      if (!displayedConversationId || isStreaming) return;
      const assistantMsg = displayedMessages.find((m) => m.id === id);
      const research = assistantMsg?.metadata?.research;
      if (!research || research.phase !== 'awaiting_approval') return;

      if (decision === 'cancel') {
        setResearchState(
          id,
          { ...research, phase: 'interrupted', label: 'Plan cancelled' },
          displayedConversationId,
        );
        return;
      }

      if (messagesAfterCount(displayedMessages, id) > 0) return;

      if (decision === 'skip-questions' || (decision === 'answer' && !options?.answers)) {
        const { clarify: _skipped, ...withoutQuestions } = research;
        setResearchState(id, withoutQuestions, displayedConversationId);
        return;
      }

      if (decision === 'answer') {
        const replan = planRegenerateRollback(displayedMessages, id);
        const askedOf = replan ? displayedMessages[replan.userIndex] : undefined;
        if (!replan || !askedOf) return;
        if (isTrialExhausted) {
          handleOpenUpgradeDialog();
          return;
        }
        const replanRefusal = resolveRegenerateBoundaryRefusal({
          conversation: displayedConversation,
          messages: displayedMessages,
          targetModelId: activeModelId,
        });
        if (replanRefusal) {
          setChatError(replanRefusal, displayedConversationId);
          return;
        }
        setRetryingResearchMessageId(id);
        try {
          await sendReplacingMessages(replan.rollbackIds, (replacing) =>
            sendMessage(askedOf.content, {
              model: activeModelId,
              conversationId: displayedConversationId,
              attachments: askedOf.attachments,
              research: true,
              researchResume: {
                sources: [],
                steps: [],
                approvedSteps: [],
                guidance: options?.answers ?? '',
                ...(research.runId ? { runId: research.runId } : {}),
              },
              ...replacing,
            }),
          );
        } finally {
          setRetryingResearchMessageId(null);
        }
        return;
      }

      const approved = options?.steps?.length
        ? options.steps
        : approvedResearchSteps(research.steps);
      if (approved.length === 0) return;
      const plan = planRegenerateRollback(displayedMessages, id);
      if (!plan) return;
      const userMsg = displayedMessages[plan.userIndex];
      if (!userMsg) return;
      if (isTrialExhausted) {
        handleOpenUpgradeDialog();
        return;
      }
      const boundaryRefusal = resolveRegenerateBoundaryRefusal({
        conversation: displayedConversation,
        messages: displayedMessages,
        targetModelId: activeModelId,
      });
      if (boundaryRefusal) {
        setChatError(boundaryRefusal, displayedConversationId);
        return;
      }

      setRetryingResearchMessageId(id);
      try {
        await sendReplacingMessages(plan.rollbackIds, (replacing) =>
          sendMessage(userMsg.content, {
            model: activeModelId,
            conversationId: displayedConversationId,
            attachments: userMsg.attachments,
            research: true,
            researchResume: {
              sources: research.sourcesForRetry ?? [],
              steps: completedResearchSteps(research.steps),
              approvedSteps: approved,
              ...(options?.deliverable ? { deliverable: options.deliverable } : {}),
              ...(options?.answers ? { guidance: options.answers } : {}),
              ...(research.runId ? { runId: research.runId } : {}),
            },
            ...(options &&
            (options.files ||
              options.allowDomains.length > 0 ||
              options.denyDomains.length > 0 ||
              options.connectors.length > 0)
              ? {
                  researchSources: {
                    files: options.files,
                    allowDomains: options.allowDomains,
                    denyDomains: options.denyDomains,
                    connectors: options.connectors,
                  },
                }
              : {}),
            ...replacing,
          }),
        );
      } finally {
        setRetryingResearchMessageId(null);
      }
    },
    [
      activeModelId,
      displayedConversation,
      displayedConversationId,
      displayedMessages,
      handleOpenUpgradeDialog,
      isStreaming,
      isTrialExhausted,
      sendMessage,
      sendReplacingMessages,
      setChatError,
      setResearchState,
    ],
  );

  const handleAgiWorkPlanDecision = useCallback(
    async (id: string, decision: AgiWorkPlanDecision) => {
      if (!displayedConversationId || isStreaming) return;
      const assistantMsg = displayedMessages.find((m) => m.id === id);
      const steps = assistantMsg?.metadata?.agiWorkPlan;
      const review = assistantMsg?.metadata?.agiWorkPlanReview;
      if (!assistantMsg || !steps?.length || !review) return;

      if (decision.kind === 'cancel') {
        const metadata: MessageMetadata = {
          ...assistantMsg.metadata,
          agiWorkPlan: steps.map((step) => ({ ...step, status: 'cancelled' as const })),
          agiWorkPlanReview: { ...review, awaitingApproval: false },
        };
        updateMessage(id, { metadata }, displayedConversationId);
        await saveAnswerMetadata(assistantMsg, metadata, (error) =>
          setChatError(
            toUserMessage(error, 'The plan was cancelled here, but the change could not be saved.'),
            displayedConversationId,
          ),
        );
        return;
      }
      if (isTrialExhausted) {
        handleOpenUpgradeDialog();
        return;
      }

      if (decision.kind === 'retry') {
        const step = steps[decision.fromIndex];
        if (!step) return;
        setRetryingResearchMessageId(id);
        try {
          await sendMessage(`Retry step ${decision.fromIndex + 1}: ${step.description}`, {
            model: activeModelId,
            conversationId: displayedConversationId,
            workMode: 'agiwork',
            agiWorkGoal: review.goal,
            agiWorkPlan: steps.slice(decision.fromIndex).map((entry) => entry.description),
          });
        } finally {
          setRetryingResearchMessageId(null);
        }
        return;
      }

      const plan = planRegenerateRollback(displayedMessages, id);
      if (!plan) return;
      const userMsg = displayedMessages[plan.userIndex];
      if (!userMsg) return;
      const boundaryRefusal = resolveRegenerateBoundaryRefusal({
        conversation: displayedConversation,
        messages: displayedMessages,
        targetModelId: activeModelId,
      });
      if (boundaryRefusal) {
        setChatError(boundaryRefusal, displayedConversationId);
        return;
      }
      setRetryingResearchMessageId(id);
      try {
        await sendReplacingMessages(plan.rollbackIds, (replacing) =>
          sendMessage(userMsg.content, {
            model: activeModelId,
            conversationId: displayedConversationId,
            attachments: userMsg.attachments,
            workMode: 'agiwork',
            agiWorkGoal: review.goal,
            agiWorkPlan: decision.steps,
            ...replacing,
          }),
        );
      } finally {
        setRetryingResearchMessageId(null);
      }
    },
    [
      activeModelId,
      displayedConversation,
      displayedConversationId,
      displayedMessages,
      handleOpenUpgradeDialog,
      isStreaming,
      isTrialExhausted,
      saveAnswerMetadata,
      sendMessage,
      sendReplacingMessages,
      setChatError,
      updateMessage,
    ],
  );

  /**
   * Continue Generation: resume the last assistant turn when it was truncated
   * at the token cap or user-stopped with partial text. Appends to the same
   * message (never a new bubble); useChatStream.continueGeneration owns the
   * continuable check and the append/persist mechanics.
   */
  const handleContinueMessage = useCallback(
    async (id: string) => {
      if (!displayedConversationId || isStreaming) return;
      if (isTrialExhausted) {
        handleOpenUpgradeDialog();
        return;
      }
      await continueGeneration(id);
    },
    [
      displayedConversationId,
      isStreaming,
      isTrialExhausted,
      handleOpenUpgradeDialog,
      continueGeneration,
    ],
  );

  const pendingFenceEdits = useRef(new Set<string>());
  const handleFenceEdit = useCallback(
    async (messageId: string, edit: AssistantFenceEdit) => {
      const conversationId = displayedConversationId;
      if (!conversationId) throw new Error('Open the chat before editing.');
      if (pendingFenceEdits.current.has(messageId)) {
        throw new Error('Another block in this message is saving. Try again when it finishes.');
      }
      const current = selectConversationMessages(conversationId)(useChatStore.getState()).find(
        (message) => message.id === messageId,
      );
      if (!current || current.role !== 'assistant' || current.isStreaming) {
        throw new Error('Wait for this response to finish before editing.');
      }
      const editedContent = applyAssistantFenceEdit(current.content, edit);
      if (editedContent === null) {
        throw new Error('This block changed. Reopen it before saving your edit.');
      }
      pendingFenceEdits.current.add(messageId);
      try {
        const conversation = useChatStore
          .getState()
          .conversations.find((item) => item.id === conversationId);
        const localEdit = conversation?.isTemporary || current.metadata?.privacyMode === 'local';
        const authToken = localEdit ? null : await getToken();
        if (!localEdit && !authToken) throw new Error('Sign in again to save this edit.');
        const saved = localEdit
          ? { content: editedContent, editRevision: null }
          : await persistAssistantFenceEdit({
              conversationId,
              messageId,
              edit,
              authToken: authToken!,
            });
        const latest = selectConversationMessages(conversationId)(useChatStore.getState()).find(
          (message) => message.id === messageId,
        );
        updateMessage(
          messageId,
          {
            content: saved.content,
            ...(saved.editRevision
              ? {
                  metadata: {
                    ...latest?.metadata,
                    [ASSISTANT_CONTENT_EDIT_METADATA_KEY]: saved.editRevision,
                  },
                }
              : {}),
          },
          conversationId,
        );
      } finally {
        pendingFenceEdits.current.delete(messageId);
      }
    },
    [displayedConversationId, getToken, updateMessage],
  );

  const handleReactMessage = useCallback(
    async (id: string, reactionType: 'up' | 'down' | null) => {
      if (!displayedConversationId) return;
      const conversationId = displayedConversationId;
      const notSaved = t('chat:messageActions.notRated', 'Your rating was not saved');
      const authToken = await getToken();
      if (!authToken) {
        reportMessageActionFailure(notSaved, id, new Error('Not authenticated'));
        return;
      }

      const reaction =
        reactionType === 'up' ? 'thumbsUp' : reactionType === 'down' ? 'thumbsDown' : null;

      try {
        await patchConversationMessageMetadata({
          conversationId,
          messageId: id,
          patch: { reaction },
          authToken,
        });
        // Read and write the conversation this reaction
        // belongs to (the PATCH above is awaited; the user may have moved on).
        const current = selectConversationMessages(conversationId)(useChatStore.getState()).find(
          (message) => message.id === id,
        );
        updateMessage(
          id,
          {
            metadata: {
              ...current?.metadata,
              reaction,
            },
          },
          conversationId,
        );
      } catch (error) {
        reportMessageActionFailure(notSaved, id, error);
      }
    },
    [displayedConversationId, getToken, reportMessageActionFailure, t, updateMessage],
  );

  // Pin/unpin a message (persists messages.metadata.isPinned; renders as the
  // pin badge and syncs cross-device).
  const handlePinMessage = useCallback(
    async (id: string) => {
      if (!displayedConversationId) return;
      const conversationId = displayedConversationId;
      // Scoped to the owning conversation (see handleReactMessage).
      const readMetadata = () =>
        selectConversationMessages(conversationId)(useChatStore.getState()).find(
          (message) => message.id === id,
        )?.metadata as (MessageMetadata & { isPinned?: boolean }) | undefined;
      const nextPinned = !readMetadata()?.isPinned;
      const notSaved = nextPinned
        ? t('chat:messageActions.notPinned', 'The message was not pinned')
        : t('chat:messageActions.notUnpinned', 'The message was not unpinned');
      const authToken = await getToken();
      if (!authToken) {
        reportMessageActionFailure(notSaved, id, new Error('Not authenticated'));
        return;
      }
      try {
        await patchConversationMessageMetadata({
          conversationId,
          messageId: id,
          patch: { isPinned: nextPinned },
          authToken,
        });
        updateMessage(
          id,
          {
            metadata: {
              ...readMetadata(),
              isPinned: nextPinned,
            },
          },
          conversationId,
        );
      } catch (error) {
        reportMessageActionFailure(notSaved, id, error);
      }
    },
    [displayedConversationId, getToken, reportMessageActionFailure, t, updateMessage],
  );

  const chatMessageProjection = useMemo(
    () =>
      displayedConversationId
        ? projectChatMessages(displayedMessages, displayedConversationId)
        : ({ messages: [], patch: null } satisfies ChatMessageProjection),
    [displayedMessages, displayedConversationId],
  );
  const chatMessages = chatMessageProjection.messages;
  const exportSession = useMemo(
    () =>
      displayedConversation ? toChatSession(displayedConversation, chatMessages.length) : null,
    [displayedConversation, chatMessages.length],
  );
  const exportMessages = useMemo(
    () =>
      chatMessages.map((message) => ({
        ...message,
        createdAt: message.createdAt ?? new Date(),
      })),
    [chatMessages],
  );
  const showWorkSession = hasMessages || hasWorkSession(displayedMessages);
  useEffect(() => {
    if (!showWorkSession) setWorkSessionPanelOpen(false);
  }, [showWorkSession, setWorkSessionPanelOpen]);
  // The dock opens itself for each Work run, keyed by the run's own turn, so
  // a dock the user closed stays closed until the next task starts.
  const activeRunKey = useMemo(
    () => taskDockRunKey(displayedConversationId, displayedMessages),
    [displayedConversationId, displayedMessages],
  );
  useEffect(() => {
    if (!isAgiWorkConversation || !activeRunKey || openedTaskDockRunKey === activeRunKey) return;
    setOpenedTaskDockRunKey(activeRunKey);
    setWorkSessionPanelOpen(true);
  }, [
    activeRunKey,
    isAgiWorkConversation,
    openedTaskDockRunKey,
    setOpenedTaskDockRunKey,
    setWorkSessionPanelOpen,
  ]);
  // A URL-owned conversation must show its transcript skeleton from the FIRST
  // paint. Clerk and useConversations start their async work in effects, so the
  // hook loading flag alone has a one-render false-empty gap that flashes the
  // new-chat greeting during a hard reload.
  const isConversationTranscriptPending = isConversationRoutePending({
    displayedConversationId,
    activeConversationId,
    displayedMessageCount: chatMessages.length,
    authLoaded,
    isConversationLoading,
  });
  const failedConversationLoad =
    isConversationTranscriptPending &&
    conversationLoadFailure?.conversationId === displayedConversationId
      ? conversationLoadFailure
      : null;
  const isConversationSidebarPending = isConversationListPending({
    authLoaded,
    isConversationLoading,
    conversationCount: conversations.length,
  });
  const isEmptyChat =
    !displayedConversationId ||
    (chatMessages.length === 0 && !isLoading && !isConversationTranscriptPending);

  useEffect(() => {
    if (!urlConversationId || activeConversationId !== urlConversationId) return;
    if (isConversationTranscriptPending || isLoading || isStreaming) return;
    const handedOff = takeConversationSend(urlConversationId);
    if (!handedOff) return;
    const outcome = handleSend(handedOff);
    if (outcome === false || outcome === SEND_GUARD_BLOCKED) setComposerPrefill(handedOff);
  }, [
    activeConversationId,
    handleSend,
    isConversationTranscriptPending,
    isLoading,
    isStreaming,
    urlConversationId,
  ]);

  const voiceModeActive = useVoiceModeActive();
  useEffect(() => () => releaseVoiceSessionOnPageExit(), []);
  const showHomeStarters =
    !threadAgent &&
    !temporaryChatActive &&
    !composerToggles?.taskRerun &&
    !(isUserTyping && isNarrowViewport) &&
    !cloudUsageBlock;
  const homeStarters = showHomeStarters ? (
    <HomeStarters
      layout={isNarrowViewport ? 'list' : 'pills'}
      isFreeTrial={isWebsiteFreeTrial}
      hostCanGenerateImage
      onPrefill={setComposerPrefill}
      onRequest={handleStarterRequest}
      composerNoticesSettled={!isNarrowViewport || managedUsageRead}
      held={isUserTyping}
    />
  ) : null;
  // On a phone the rows sit directly on the composer block, so the active list goes above them.
  const emptyStateExtras =
    compact || voiceModeActive ? null : isNarrowViewport ? (
      <>
        {canUseAgiWorkHome && <HomeActiveTasks className="mt-0" />}
        {homeStarters}
      </>
    ) : (
      <>
        {homeStarters}
        {canUseAgiWorkHome && <HomeActiveTasks />}
      </>
    );
  // The block of a wide empty chat is centred, so anything that joins it moves the composer. A
  // usage line that arrives under a draft hangs below the block instead of taking room in it.
  const usageLineShown = liveUsageWarning !== null;
  const [usageLineBeforeDraft, setUsageLineBeforeDraft] = useState(false);
  if (!isUserTyping && usageLineBeforeDraft !== usageLineShown) {
    setUsageLineBeforeDraft(usageLineShown);
  }
  const usageLineHangs =
    isUserTyping &&
    !usageLineBeforeDraft &&
    isEmptyChat &&
    !isNarrowViewport &&
    !compact &&
    !voiceModeActive;
  const usageBanner = usageLineHangs ? null : usageLine;
  const voiceFocusMode = useVoiceSessionStore((state) => state.focusMode);
  const voiceActivityMessageId = useVoiceSessionStore((state) => state.activityMessageId);
  const setVoiceActivityMessageId = useVoiceSessionStore((state) => state.setActivityMessageId);

  const voiceTranscriptIdsRef = useRef(new Set<string>());

  const handleVoiceEnsureConversation = useCallback(
    async (authority: RequestAuthority, bindConversation: (id: string) => void) => {
      authority.assertCurrent();
      if (displayedConversationId && conversations.some((c) => c.id === displayedConversationId)) {
        return displayedConversationId;
      }
      const created = await createConversation(
        NEW_CHAT_TITLE,
        savedModelForNewChat(activeModelId),
        activeProjectId,
        {
          authority,
          shouldActivate: () => false,
        },
      );
      authority.assertCurrent();
      if (!created) return null;
      bindConversation(created.id);
      adoptPendingComposerToggles(created.id);
      if (!urlConversationId) setBareChatSessionId(created.id);
      adoptConversationUrl(surfaceConversationHref(created.id));
      return created.id;
    },
    [
      displayedConversationId,
      conversations,
      createConversation,
      activeModelId,
      activeProjectId,
      adoptPendingComposerToggles,
      urlConversationId,
      surfaceConversationHref,
    ],
  );

  const handleVoiceDiscardConversation = useCallback(
    (conversationId: string) => {
      setBareChatSessionId(null);
      setActiveConversation(null);
      adoptConversationUrl(surfaceRootHref);
      void deleteConversation(conversationId);
    },
    [deleteConversation, setActiveConversation, surfaceRootHref],
  );

  const handleVoiceTranscript = useCallback(
    (conversationId: string, turn: VoiceTranscriptTurn, authority: RequestAuthority) => {
      if (!authority.isCurrent()) return;
      // A caption is speech the transcript does not keep: an acknowledgement
      // while the backend works, or the spoken form of a typed turn's answer.
      // Words that streamed in before the turn was known to be one leave again.
      if (turn.kind === 'caption') {
        if (voiceTranscriptIdsRef.current.delete(turn.turnId)) {
          deleteMessage(turn.turnId, conversationId);
        }
        return;
      }
      const written = turn.final && turn.work?.answer ? turn.work.answer : turn.text;
      const metadata =
        turn.final && turn.work ? liveVoiceTurnMetadata(turn.work, turn.text) : undefined;
      const hasMetadata = metadata !== undefined && Object.keys(metadata).length > 0;
      if (voiceTranscriptIdsRef.current.has(turn.turnId)) {
        updateMessage(
          turn.turnId,
          {
            content: written,
            isStreaming: !turn.final,
            ...(hasMetadata ? { metadata } : {}),
          },
          conversationId,
        );
      } else {
        voiceTranscriptIdsRef.current.add(turn.turnId);
        noteMessageUnsent(turn.turnId);
        addMessage(
          {
            id: turn.turnId,
            role: turn.role,
            content: written,
            createdAt: new Date().toISOString(),
            isStreaming: !turn.final,
            ...(hasMetadata ? { metadata } : {}),
          },
          conversationId,
        );
      }
      if (!turn.final) return;
      saveUnderParent(
        () => shownParentId(conversationId, turn.turnId),
        (parent) =>
          saveMessageToDb(
            conversationId,
            {
              id: turn.turnId,
              role: turn.role,
              content: written,
              ...(hasMetadata ? { metadata } : {}),
              ...parent,
              continues: turn.role === 'user',
            },
            mediaPersistenceToken(authority),
          ),
      ).catch((error: unknown) => {
        if (!authority.isCurrent()) return;
        console.warn('[voice] Could not save a voice turn to history:', error);
        toast.error('Part of this voice conversation could not be saved to your history.', {
          id: `voice-transcript-save-${conversationId}`,
        });
      });
    },
    [addMessage, deleteMessage, updateMessage],
  );

  const voiceActivity = useMemo(() => {
    if (!voiceActivityMessageId) return null;
    const message = displayedMessages.find((m) => m.id === voiceActivityMessageId);
    return message?.metadata?.agentActivity ?? null;
  }, [displayedMessages, voiceActivityMessageId]);

  const handleVoiceSend = useCallback(
    (text: string) => {
      const outcome = handleSend(text);
      return outcome !== false && outcome !== SEND_GUARD_BLOCKED;
    },
    [handleSend],
  );

  const handleVoiceStartWorkTask = useCallback(
    (goal: string, conversationId: string, authority: RequestAuthority) => {
      if (!authority.isCurrent()) return false;
      const outcome = handleSend(
        goal,
        undefined,
        undefined,
        {
          workMode: AGI_WORK_MODE,
          agiWorkGoal: buildAgiWorkGoalInput(goal),
        },
        { conversationId, authority },
      );
      return outcome !== false && outcome !== SEND_GUARD_BLOCKED;
    },
    [handleSend],
  );

  const handleVoiceOpenLibrary = useCallback(() => {
    const href = APP_NAV_DESTINATIONS.find(
      (destination) => destination.id === VOICE_LIBRARY_NAV_ID,
    )?.href;
    if (href) router.push(href);
  }, [router]);

  const handleVoiceOpenConnectors = useCallback(() => {
    openSettings(VOICE_CONNECTORS_SETTINGS_SECTION);
  }, [openSettings]);

  const routingProfile = useModelStore((s) => s.routingProfile);
  const autoModelId = getDefaultAutoRoutingProfile().id;
  const voiceChatIntelligence =
    billingPolicyReady &&
    localModelSelection === null &&
    cloudModelId === autoModelId &&
    canAccessAutoRoutingProfileForTier(autoModelId, subscriptionTier)
      ? {
          choice: routingProfile,
          onChange: (choice: RoutingProfileChoice) => {
            void handleConversationModelChange(conversationModelForRoutingChoice(choice)).then(
              (saved) => {
                if (saved) applyRoutingChoice(choice);
                else toast.error('Could not save the model for this conversation.');
              },
            );
          },
        }
      : undefined;

  // The reply a typed voice turn waits for: the newest chat answer, never a
  // transcript turn the call itself wrote, and never a failed turn.
  const latestChatReply = displayedMessages.findLast(
    (message) =>
      message.role === 'assistant' &&
      Boolean(message.id) &&
      !voiceTranscriptIdsRef.current.has(message.id),
  );
  const voiceLatestReply =
    latestChatReply?.id && !latestChatReply.metadata?.errorCode
      ? {
          id: latestChatReply.id,
          text: typeof latestChatReply.content === 'string' ? latestChatReply.content : '',
          streaming: Boolean(latestChatReply.isStreaming),
        }
      : null;
  const voiceSurfaceProps = {
    managed: voiceManaged,
    turnActive: isLoading || isStreaming,
    latestReply: voiceLatestReply,
    modelSelector: (
      <ComposerFooter
        conversationId={displayedConversationId}
        inline
        className="min-w-0 shrink"
        showModelSelector
        lockModelSelector={false}
        onUpgradeRequest={handleOpenUpgradeDialog}
        onModelChange={handleConversationModelChange}
        fastModeDisabledByWorkspace={fastModeDisabledByWorkspace}
      />
    ),
    conversationId: displayedConversationId ?? null,
    onSend: handleVoiceSend,
    onStartWorkTask: handleVoiceStartWorkTask,
    onEnsureConversation: handleVoiceEnsureConversation,
    onDiscardConversation: handleVoiceDiscardConversation,
    onTranscript: handleVoiceTranscript,
    onNewChat: handleNewChat,
    onOpenLibrary: handleVoiceOpenLibrary,
    onOpenConnectors: handleVoiceOpenConnectors,
    chatIntelligence: voiceChatIntelligence,
  };

  const turnFailureNotice = resolveTurnFailureNotice({
    error: chatError,
    transcriptMounted: !isConversationTranscriptPending && !isEmptyChat,
    paywallOwnsTurn: showsInlinePaywall,
  });
  const lastChatMessage = chatMessages[chatMessages.length - 1];
  const savedUsageRefusalReason = useSavedUsageRefusal(lastChatMessage, {
    usage: managedUsageSummary,
    usageFailed: Boolean(managedUsageError),
    enabled: usageLimitsBindModel && !creditsPay,
  });
  const linkedFrom = displayedConversation?.continuedFrom ?? null;
  const continuationSummary = displayedConversation?.continuationSummary ?? null;
  const continuedFromHeader = useMemo(() => {
    // A continuation whose original was purged loses the link but keeps the
    // summary the model still reads, so it shows as continued from an earlier
    // chat with that summary readable. A chat with neither shows no header.
    const continuedFrom =
      linkedFrom ?? (continuationSummary?.trim() ? { conversationId: null, title: null } : null);
    return continuedFrom ? (
      <ContinuedFromHeader
        continuedFrom={continuedFrom}
        summary={continuationSummary}
        hrefFor={conversationHref}
        renderLink={renderContinuedFromLink}
      />
    ) : null;
  }, [linkedFrom, continuationSummary]);
  const refusedChatMessage = chatMessages[chatMessages.length - 2];
  const contextWindowFullNotice = (
    <ContextWindowFullNotice
      className="mb-2"
      lastMessage={lastChatMessage}
      refusedText={refusedChatMessage?.role === 'user' ? refusedChatMessage.content : null}
      conversationId={displayedConversationId}
      isTemporary={temporaryChatActive}
      holdsLocalOrOwnKeyMessages={conversationHoldsLocalOrOwnKeyTurns(
        displayedMessages,
        displayedConversation?.model,
      )}
      planTier={subscriptionTier}
      onUpgrade={() => handleOpenUpgradeDialog()}
      onOpenConversation={(conversationId) => router.push(conversationHref(conversationId))}
      onStartNewChat={(draft) => {
        const temporary = temporaryChatActive;
        handleNewChat();
        if (temporary) useChatStore.getState().setPendingTemporaryChat(true);
        if (draft) setComposerPrefill(draft);
      }}
    />
  );
  const turnErrorNotice = useTurnErrorNotice({
    lastMessage: lastChatMessage,
    isLoading: isLoading && !isStreaming,
    turnError: turnFailureNotice.placement === 'inline' ? turnFailureNotice.message : null,
  });
  const imageFailureRetry =
    lastChatMessage && isImageGenerationFailure(lastChatMessage)
      ? failedImageRetryRequest(lastChatMessage.metadata, Date.now())
      : undefined;
  const retryFailedImage = (messageId: string, request: ImageRevisionRequest) => {
    const session = captureSessionSnapshot();
    if (!session) return;
    const conversationId = displayedConversationId;
    handleRegenerateImageInPlace(messageId, request).catch((error: unknown) => {
      if (!session.isCurrent()) return;
      const failed = conversationId
        ? readMessageMetadata(conversationId, messageId)?.errorCode === IMAGE_GENERATION_FAILED_CODE
        : false;
      if (!failed) toast.error(toUserMessage(error, 'The image could not be retried. Try again.'));
    });
  };
  const needsProviderConfiguration =
    lastChatMessage?.metadata?.['errorCode'] === 'provider_not_configured';
  const accountBlockOwnsTurn =
    lastChatMessage?.role === 'user' && (isTrialExhausted || Boolean(cloudUsageBlock));
  const {
    dock: approvalDock,
    question: approvalQuestion,
    waiting: approvalWaiting,
    saysUnsent: questionSaysUnsent,
  } = useApprovalDockState({
    messages: displayedMessages,
    conversationId: displayedConversationId,
    onResolve: resolveToolApproval,
  });
  const questionOwnsTurnError =
    questionSaysUnsent && !needsProviderConfiguration && !turnNeedsTwoFactor(lastChatMessage);
  const turnErrorNoticeElement =
    turnErrorNotice && lastChatMessage && !accountBlockOwnsTurn && !questionOwnsTurnError ? (
      <TranscriptNotice
        role="alert"
        tone="danger"
        icon={CircleAlert}
        className="mb-2"
        message={savedUsageRefusalReason ?? turnErrorNotice}
        {...(imageFailureRetry !== undefined || needsProviderConfiguration
          ? {
              actionSlot: (
                <Link
                  href={STATUS_PAGE_HREF}
                  className="flex min-h-6 shrink-0 items-center rounded-md px-2 py-1 font-medium text-foreground underline-offset-2 transition-colors hover:bg-muted hover:underline pointer-coarse:min-h-11"
                >
                  Status
                </Link>
              ),
            }
          : turnNeedsTwoFactor(lastChatMessage)
            ? {
                actionSlot: (
                  <button
                    type="button"
                    onClick={() => openSettings('security')}
                    className="flex min-h-6 shrink-0 items-center rounded-md px-2 py-1 font-medium text-foreground underline-offset-2 transition-colors hover:bg-muted hover:underline pointer-coarse:min-h-11"
                  >
                    Turn on two-factor
                  </button>
                ),
              }
            : {})}
        {...(imageFailureRetry === undefined && !needsProviderConfiguration
          ? {
              action: {
                label: 'Retry',
                ariaLabel: 'Retry this turn',
                icon: RefreshCw,
                onClick: () => void handleRegenerateMessage(lastChatMessage.id),
              },
            }
          : imageFailureRetry
            ? {
                action: {
                  label: 'Retry',
                  ariaLabel: 'Retry this image',
                  icon: RefreshCw,
                  onClick: () => retryFailedImage(lastChatMessage.id, imageFailureRetry),
                },
              }
            : {})}
      />
    ) : null;

  const loadingConversationIds = useChatStore((s) => s.loadingConversationIds);
  const streamingConversationIds = useChatStore((s) => s.streamingConversationIds);
  const runningConversationIds = useMemo(
    () => new Set([...loadingConversationIds, ...streamingConversationIds]),
    [loadingConversationIds, streamingConversationIds],
  );
  const inputWaiting = displayedMessages.some(
    (message) =>
      message.metadata?.tools?.some((tool) => tool.status === 'awaiting_input') &&
      isInputTurnLive(message.id),
  );
  const requestOutdated = !approvalWaiting && hasPendingApproval(displayedMessages);
  const openChatNeedsYou = approvalWaiting ? true : requestOutdated ? false : undefined;
  const sidebarSessions = useMemo<SidebarSession[]>(
    () =>
      toSidebarSessions(conversations, {
        isUnread,
        decorate: (c) => ({
          ...(c.workMode === AGI_WORK_MODE || workModeByConversation[c.id] === AGI_WORK_MODE
            ? { agiWork: true }
            : {}),
          ...(runningConversationIds.has(c.id) ? { runState: 'running' as const } : {}),
          ...(((c.id === displayedConversationId ? openChatNeedsYou : undefined) ?? c.needsYou)
            ? { needsYou: true }
            : {}),
        }),
      }),
    [
      conversations,
      isUnread,
      displayedConversationId,
      openChatNeedsYou,
      runningConversationIds,
      workModeByConversation,
    ],
  );

  // Top-level destinations stay visible in the production sidebar. The rail body
  // still owns chat recents; the Chat item is the stable mode destination paired
  // with Code, not a second recents list. Skills, Plugins, and Connectors live in
  // the Settings modal; the 'Customize' entry opens General because that is where
  // the user's name, work profile, and cross-chat instructions are edited.
  //
  // The rail itself is defined ONCE in `app-nav-items.ts` and shared with
  // WebAppShell. Add or reorder destinations there.
  const hiddenNavIds = useSettingsStore((state) => state.hiddenNavIds) ?? EMPTY_NAV_IDS;
  const navOverflow = useNavOverflow();
  const healthSpaceAvailable = useHealthSpaceAvailable();
  const agentPins = useAgentNavPins(!compact);

  const sidebarNavItems = useMemo<SidebarNavItem[]>(
    () =>
      buildAppNavItems({
        pathname: pathname ?? '/chat',
        navigate: (href) => router.push(href),
        isAdmin: isWorkspaceAdmin,
        hiddenIds: hiddenNavIds,
        disabledFeatures,
        healthSpaceAvailable,
        translate: (key, fallback) => t(`common:${key}`, { defaultValue: fallback }),
        agentPins,
      }),
    [
      agentPins,
      disabledFeatures,
      healthSpaceAvailable,
      hiddenNavIds,
      isWorkspaceAdmin,
      pathname,
      router,
      t,
    ],
  );

  const handleLogout = useLogOut(logout);

  const currentTier = subscription?.tier;
  const {
    displayName,
    userInitial,
    tierLabel,
    showFreeUpgrade,
    isLoading: isAccountLoading,
  } = resolveChatAccountDisplay(user, subscription?.tier, billingPolicyReady);

  // Shared between the expanded footer's dropdown and the collapsed rail's
  // compact trigger, and with WebAppShell's account menu via the shared
  // AccountMenuItems component, so none of them can drift into a different
  // menu.
  const accountMenuItems = (
    <AccountMenuItems
      email={isAccountLoading ? null : user?.email}
      onManageWorkspace={() => {
        setMobileNavOpen(false);
        openSettings('team');
      }}
      onOpenSettings={(section) => {
        setMobileNavOpen(false);
        openSettings(section);
      }}
      onPrepareSettings={prepareSettings}
      onOpenHelp={() => {
        setMobileNavOpen(false);
        openGetHelp(() => router.push('/help'));
      }}
      onOpenFeedback={() => {
        setMobileNavOpen(false);
        setFeedbackOpen(true);
      }}
      onOpenKeyboardShortcuts={() => {
        setMobileNavOpen(false);
        setKeyboardShortcutsOpen(true);
      }}
      showUpgrade={hasSelfServeUpgradePath(subscriptionTier)}
      onUpgrade={() => {
        setMobileNavOpen(false);
        handleOpenUpgradeDialog();
      }}
      onLogout={() => void handleLogout()}
    />
  );

  const sidebarFooterSlot = (
    <AccountFooter
      loading={isAccountLoading}
      displayName={displayName}
      initial={userInitial}
      tierLabel={tierLabel}
      isFreeTier={showFreeUpgrade}
      menuItems={accountMenuItems}
      onFreePlanUpgrade={() => {
        setMobileNavOpen(false);
        handleOpenUpgradeDialog();
      }}
    />
  );

  const sidebarCollapsedFooterSlot = (
    <AccountRail
      loading={isAccountLoading}
      displayName={displayName}
      initial={userInitial}
      menuItems={accountMenuItems}
    />
  );

  // ONE Sidebar wiring, rendered either as the desktop rail or inside the
  // narrow-viewport Sheet. The handlers that close the drawer stay handlers:
  // the drawer's dismissal is a consequence of the action, not a listener.
  const handleSidebarNewChat = useCallback(() => {
    setMobileNavOpen(false);
    handleNewChat();
  }, [handleNewChat]);
  const handleSidebarOpenSearch = useCallback(() => {
    setMobileNavOpen(false);
    handleOpenSearch();
  }, [handleOpenSearch]);
  const handleSidebarOpenAllChats = useCallback(() => {
    setMobileNavOpen(false);
    router.push(CHATS_AND_TASKS_ROUTE);
  }, [router]);
  const handleSidebarOpenUsage = useCallback(() => {
    setMobileNavOpen(false);
    openSettings('usage');
  }, [openSettings]);
  const handleShowApprovalMessage = useCallback(
    (messageId: string) => {
      const url = new URL(window.location.href);
      url.searchParams.set('highlightMessage', messageId);
      router.replace(url.pathname + url.search, { scroll: false });
    },
    [router],
  );
  const handleReviewApprovals = useCallback(() => {
    openSettings('capabilities');
  }, [openSettings]);
  const handleSidebarSelect = useCallback(
    (id: string) => {
      setMobileNavOpen(false);
      handleSelectSession(id);
    },
    [handleSelectSession],
  );
  const handleSidebarDelete = useCallback(
    (id: string) => void handleDeleteSession(id),
    [handleDeleteSession],
  );

  const handleSidebarOpenCode = useCallback(() => router.push(CODE_ROUTES.root), [router]);

  const sharedSidebarProps = {
    sessions: sidebarSessions,
    hasUnreadConversations: sidebarSessions.some((session) => session.unread && !session.archived),
    projects: sidebarProjects,
    activeSessionId: displayedConversationId ?? undefined,
    isLoading: isConversationSidebarPending,
    error: conversationListError,
    onRetryLoad: () => void fetchConversations(),
    hasMoreSessions: hasMoreConversations,
    isLoadingMoreSessions: isLoadingMoreConversations,
    onLoadMoreSessions: () => void loadMoreConversations(),
    mode: 'cloud' as const,
    headerSlot: <SidebarWordmark />,
    onNewChat: handleSidebarNewChat,
    onOpenCode: disabledFeatures.includes('code') ? undefined : handleSidebarOpenCode,
    onToggleCollapse: handleToggleSidebar,
    onOpenSearch: handleSidebarOpenSearch,
    onOpenAllChats: handleSidebarOpenAllChats,
    allChatsHref: CHATS_AND_TASKS_ROUTE,
    navItems: sidebarNavItems,
    ...navOverflow,
    footerSlot: sidebarFooterSlot,
    collapsedFooterSlot: sidebarCollapsedFooterSlot,
    getSessionHref: (session: SidebarSession) => conversationHref(session.id),
    // The two props the shared Sidebar's usage widget needs.
    showUsageWidget:
      currentTier !== undefined &&
      !isFreeBillingPlanTier(currentTier) &&
      managedUsageSummary !== null,
    budgetPercent: managedBudget.percent,
    budgetWindowLabel: managedBudget.windowLabel,
    budgetWindow: managedBudget.bucket,
    budgetResetLabel: managedBudget.resetLabel,
    onOpenUsage: handleSidebarOpenUsage,
    onSelect: handleSidebarSelect,
    onDelete: handleSidebarDelete,
    onRename: handleRenameSession,
    onTogglePin: handlePinSession,
    onArchive: handleArchiveSession,
    onRestore: handleArchiveSession,
    onShare: handleShareSession,
    onMarkUnread: handleMarkUnreadSession,
    onMoveToProject: handleMoveToProjectSession,
    onProjectOpen: handleProjectOpen,
    onProjectNewChat: handleProjectNewChat,
    onProjectRename: handleProjectRename,
    onProjectShare: (id: string) => void handleProjectShare(id),
    onProjectSettings: handleProjectSettings,
    onProjectPin: handleProjectPin,
    onProjectDelete: handleProjectDelete,
    onProjectCreate: handleProjectCreate,
  };

  // The shell ends where the consent banner begins rather than running under
  // it. The banner is fixed at z-[var(--z-dropdown)] and its card takes pointer events, so
  // anything in that strip was unreachable until it was answered: measured at
  // 1440x900, the account menu sat at y=826 and the token-budget row at y=792,
  // both inside a card spanning y=737-900, and the account menu is how you
  // reach settings, billing and sign-out. WebAppShell carries the same
  // treatment; /chat has its own shell and needed it separately.
  return (
    <div
      data-chat-surface={compact ? 'quick-ask' : 'full'}
      data-voice-mode={voiceModeActive ? 'true' : undefined}
      className="fixed inset-0 flex overflow-hidden bg-[var(--chat-bg)] text-[var(--chat-text-primary)]"
    >
      {/* Dialogs lifted from ChatSidebar to the page level */}
      {/* Destructive-action confirm (delete conversation / delete project). One
          instance for the page; `confirmDestructive` fills in the copy. */}
      {destructiveConfirmDialog}
      {memoryCommandDialog}
      {keepTemporaryChatDialog}
      <DraftConflictDialog
        conflict={draftConflict.conflict}
        onResolve={draftConflict.resolveConflict}
        onClose={draftConflict.closeConflict}
      />
      <GlobalSearchDialog open={searchDialogOpen} onOpenChange={setSearchDialogOpen} />
      <ComposerFeedbackDialog
        open={feedbackOpen}
        onOpenChange={setFeedbackOpen}
        conversationId={displayedConversationId}
        hideTrigger
      />
      <KeyboardShortcutsDialog
        open={keyboardShortcutsOpen}
        onOpenChange={setKeyboardShortcutsOpen}
        shortcuts={KEYBOARD_SHORTCUT_DOCS}
      />

      {!compact && chatSidebarMode !== 'drawer' && (
        <Sidebar
          {...sharedSidebarProps}
          collapsed={chatSidebarMode === 'rail' ? true : sidebarShownCollapsed}
          width={sidebarWidth}
          onWidthChange={setSidebarWidth}
          onToggleCollapse={
            chatSidebarMode === 'rail' ? () => setMobileNavOpen(true) : handleToggleSidebar
          }
        />
      )}

      {!compact && sidebarUsesOverlay && (
        <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
          <SheetContent
            id={MOBILE_NAV_DRAWER_ID}
            side="left"
            hideCloseButton
            tabIndex={-1}
            className="w-[280px] max-w-[85vw] gap-0 overflow-y-auto overscroll-contain p-0 outline-none [scrollbar-width:thin]"
            data-testid="chat-mobile-nav-drawer"
            onEscapeKeyDown={keepOpenForMenuEscape}
            onOpenAutoFocus={focusDrawerItself}
            onCloseAutoFocus={(event) => {
              // The sheet opens from a button outside it, so Radix has no
              // trigger to hand focus back to and would drop it on the body.
              event.preventDefault();
              mobileNavTriggerRef.current?.focus();
            }}
          >
            <SheetTitle className="sr-only">{t('chat:openNavigation')}</SheetTitle>
            <Sidebar
              {...sharedSidebarProps}
              collapsed={false}
              width={MOBILE_NAV_DRAWER_WIDTH}
              className="h-full max-w-full"
              onToggleCollapse={() => setMobileNavOpen(false)}
            />
          </SheetContent>
        </Sheet>
      )}

      {/* Main area + artifact workbench */}
      <div
        className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden"
        aria-hidden={sidebarUsesOverlay && mobileNavOpen ? true : undefined}
        inert={sidebarUsesOverlay && mobileNavOpen ? true : undefined}
      >
        <ProductNoticeHost />
        <div
          id="main-content"
          role="main"
          tabIndex={-1}
          className={cn(
            'relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden sm:min-w-[320px]',
            compact && !urlConversationId && 'pt-[var(--agi-product-notice-inset,0px)]',
          )}
        >
          {compact ? (
            urlConversationId ? (
              <header
                data-quick-ask-header=""
                className="mb-[var(--agi-product-notice-inset,0px)] flex h-10 shrink-0 items-center justify-between gap-2 border-b border-[var(--chat-border-subtle)] px-3 pointer-coarse:h-12"
              >
                <a
                  href={conversationHref(urlConversationId)}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  {t('chat:quickAsk.openFullChat', 'Open full chat')}
                </a>
                <a
                  href={QUICK_ASK_PATH}
                  aria-label={t('chat:quickAsk.newChat', 'New chat')}
                  title={t('chat:quickAsk.newChat', 'New chat')}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11 pointer-coarse:w-11"
                >
                  <SquarePen className="h-4 w-4" aria-hidden="true" />
                </a>
              </header>
            ) : null
          ) : (
            <header
              ref={appHeaderRef}
              data-app-header=""
              data-window-edge="offset"
              className="@container relative mb-[var(--agi-product-notice-inset,0px)] flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[var(--chat-border-subtle)] px-3 max-md:ps-2"
            >
              {hasMessages ? (
                <h1 className="sr-only">
                  {activeConversationTitle && activeConversationTitle !== NEW_CHAT_TITLE
                    ? activeConversationTitle
                    : t('chat:header.untitledConversation', 'Conversation')}
                  {isAgiWorkConversation ? AGI_WORK_TITLE_SUFFIX : null}
                </h1>
              ) : null}
              {/* Title left, actions right, the arrangement both leaders use. The
                chevron menu carries the row actions (rename, move, share,
                print, export, branch, delete); Share keeps its own control in
                the trailing cluster beside the drawer toggles. */}
              <div className="flex min-w-0 flex-1 items-center gap-1 pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11">
                {isNarrowViewport && (
                  <Button
                    ref={mobileNavTriggerRef}
                    variant="ghost"
                    size="sm"
                    onClick={() => setMobileNavOpen(true)}
                    aria-label={t('chat:openNavigation')}
                    aria-expanded={mobileNavOpen}
                    aria-controls={MOBILE_NAV_DRAWER_ID}
                    className="-ms-1 h-8 w-8 shrink-0 p-0 max-md:ms-0 pointer-coarse:h-11 pointer-coarse:w-11"
                  >
                    <Menu className="h-5 w-5" aria-hidden="true" />
                  </Button>
                )}
                {voiceModeActive && <VoiceHeaderLabel />}
                {!voiceModeActive && temporaryChatActive && !hasMessages && (
                  <div
                    className="flex min-w-0 shrink-0 items-center gap-1.5 text-[13px] font-medium text-foreground"
                    title={t('chat:header.temporaryChatRetentionNote')}
                  >
                    <EyeOff
                      className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="shrink-0">{t('chat:header.temporaryChat')}</span>
                    <span className="hidden truncate text-caption font-normal text-muted-foreground sm:inline">
                      {t('chat:header.temporaryChatRetentionNote')}
                    </span>
                  </div>
                )}
                {!voiceModeActive && temporaryChatActive && hasMessages && (
                  <span
                    className="flex shrink-0 items-center gap-1.5 text-[13px] font-medium text-foreground"
                    role="status"
                    title={t('chat:header.temporaryChatRetentionNote')}
                  >
                    <EyeOff className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    <span className="shrink-0">{t('chat:header.temporaryChat')}</span>
                  </span>
                )}
                {!voiceModeActive && temporaryChatActive && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={temporaryChatPersonalized}
                    aria-label={t('chat:header.temporaryChatPersonalized')}
                    title={t('chat:header.temporaryChatPersonalizationHint')}
                    onClick={() => setTemporaryChatPersonalized(!temporaryChatPersonalized)}
                    className="ms-1 inline-flex h-7 min-w-[24px] shrink-0 items-center rounded-md border border-border px-2 text-caption font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {temporaryChatPersonalized
                      ? t('chat:header.temporaryChatPersonalized')
                      : t('chat:header.temporaryChatUnpersonalized')}
                  </button>
                )}
                {!voiceModeActive && threadAgent ? (
                  <AgentThreadHeader
                    agent={threadAgent}
                    panelOpen={agentPanelOpen}
                    onTogglePanel={() => toggleSecondaryPanel('agent')}
                  />
                ) : null}
                {!voiceModeActive &&
                  !threadAgent &&
                  !temporaryChatActive &&
                  !hasMessages &&
                  isConversationTranscriptPending &&
                  !failedConversationLoad && <ConversationTitlePlaceholder />}
                {!voiceModeActive &&
                  !threadAgent &&
                  hasMessages &&
                  activeConversationTitle &&
                  activeConversationTitle !== NEW_CHAT_TITLE &&
                  displayedConversationId && (
                    <ConversationTitleMenu
                      title={activeConversationTitle}
                      agiWork={isAgiWorkConversation}
                      projects={sidebarProjects}
                      projectId={conversationProjectId}
                      onRename={(next) => handleRenameSession(displayedConversationId, next)}
                      onMoveToProject={
                        temporaryChatActive
                          ? undefined
                          : (projectId) =>
                              handleMoveToProjectSession(displayedConversationId, projectId)
                      }
                      archived={displayedConversation?.isArchived ?? false}
                      onArchiveToggle={() => handleArchiveSession(displayedConversationId)}
                      onDelete={() => void handleDeleteSession(displayedConversationId)}
                      // Ctrl+P alone could never work here: the transcript is
                      // virtualized, so the browser would print only the rows in
                      // the DOM and the result would look complete.
                      onPrint={() => void printConversation()}
                      onExport={() => setExportDialogOpen(true)}
                      onShare={temporaryChatActive ? undefined : () => setShareDialogOpen(true)}
                      onEditInstructions={
                        temporaryChatActive ? undefined : () => setInstructionsDialogOpen(true)
                      }
                      hasInstructions={Boolean(displayedConversation?.instructions)}
                      // Conversation-level fork. The branch API and its hook were
                      // already live for per-message branching; only this entry
                      // point was missing. Branching from the LAST message
                      // duplicates the whole thread.
                      onFork={
                        displayedMessages.length > 0
                          ? () => {
                              const last = displayedMessages[displayedMessages.length - 1];
                              if (last?.id) void createBranch(last.id);
                            }
                          : undefined
                      }
                      onCopyMarkdown={
                        displayedMessages.length > 0
                          ? () => {
                              copyConversationMarkdown(
                                activeConversationTitle,
                                displayedMessages.map((message) => ({
                                  role: message.role,
                                  content:
                                    typeof message.content === 'string' ? message.content : '',
                                })),
                              ).then(
                                () => toastCopied(),
                                () => toast.error('Could not copy to clipboard'),
                              );
                            }
                          : undefined
                      }
                    />
                  )}
              </div>

              {/*
              Four fixed controls beside the title left it 24px of a 255px name
              at 320px - one character and an ellipsis. The panel toggles
              collapse behind one control on a phone, and Share keeps its home
              in the title menu; they keep their own state and labels, so
              nothing is lost but the width.
            */}
              {/* Voice keeps its own approvals and sources inline, so the panel
                  toggles mean nothing there; only Share stays, as in ChatGPT. */}
              <div
                className={cn(
                  'flex shrink-0 items-center gap-1.5 pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11 @min-[40rem]:hidden',
                  voiceModeActive && 'hidden',
                )}
              >
                {hasMessages && (
                  <ApprovalInbox
                    messages={displayedMessages}
                    onResolve={resolveToolApproval}
                    onShowMessage={handleShowApprovalMessage}
                  />
                )}
                {threadAgent ? (
                  <AgentThreadPanelToggle
                    agent={threadAgent}
                    open={agentPanelOpen}
                    onToggle={() => toggleSecondaryPanel('agent')}
                  />
                ) : null}
                {onFreePlan && !hasMessages && !voiceModeActive && (
                  <HeaderUpgradeButton
                    onClick={() => handleOpenUpgradeDialog()}
                    testId="header-upgrade-pill-narrow"
                  />
                )}
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-9 w-9 p-0"
                      aria-label={t('chat:openPanels', 'Panels')}
                    >
                      <PanelsTopLeft className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="end"
                    aria-label={t('chat:openPanels', 'Panels')}
                    className="flex w-auto flex-row gap-1.5 p-1.5 pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11"
                  >
                    {hasMessages && showWorkSession && (
                      <WorkSessionToggleButton
                        messages={displayedMessages}
                        open={workSessionPanelOpen}
                        onToggle={() => toggleSecondaryPanel('work')}
                        agiWork={isAgiWorkConversation}
                      />
                    )}
                    <ResearchToggleButton onToggle={() => toggleSecondaryPanel('research')} />
                    {conversationProject ? (
                      <ProjectSourcesToggleButton
                        open={projectSourcesOpen}
                        onToggle={() => toggleSecondaryPanel('sources')}
                      />
                    ) : null}
                    <ArtifactsToggleButton onToggle={() => toggleSecondaryPanel('artifacts')} />
                  </PopoverContent>
                </Popover>
              </div>

              <div className="hidden shrink-0 items-center gap-1.5 pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11 @min-[40rem]:flex">
                {onFreePlan && (
                  <HeaderUpgradeButton
                    onClick={() => handleOpenUpgradeDialog()}
                    testId="header-upgrade-pill"
                  />
                )}
                {hasMessages && !voiceModeActive && (
                  <ApprovalInbox
                    messages={displayedMessages}
                    onResolve={resolveToolApproval}
                    onShowMessage={handleShowApprovalMessage}
                  />
                )}
                {!voiceModeActive && threadAgent ? (
                  <AgentThreadPanelToggle
                    agent={threadAgent}
                    open={agentPanelOpen}
                    onToggle={() => toggleSecondaryPanel('agent')}
                  />
                ) : null}
                {hasMessages && !temporaryChatActive && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShareDialogOpen(true)}
                    className="gap-1.5"
                    aria-label={t('chat:shareConversation')}
                  >
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden text-sm @min-[52rem]:inline">{t('common:share')}</span>
                  </Button>
                )}
                {!voiceModeActive && hasMessages && showWorkSession && (
                  <WorkSessionToggleButton
                    messages={displayedMessages}
                    open={workSessionPanelOpen}
                    onToggle={() => toggleSecondaryPanel('work')}
                    agiWork={isAgiWorkConversation}
                  />
                )}
                {!voiceModeActive && (
                  <ResearchToggleButton onToggle={() => toggleSecondaryPanel('research')} />
                )}
                {!voiceModeActive && conversationProject ? (
                  <ProjectSourcesToggleButton
                    open={projectSourcesOpen}
                    onToggle={() => toggleSecondaryPanel('sources')}
                  />
                ) : null}
                {!voiceModeActive && (
                  <OutputsPopoverButton
                    messages={displayedMessages}
                    fallback={
                      <ArtifactsToggleButton onToggle={() => toggleSecondaryPanel('artifacts')} />
                    }
                  />
                )}
              </div>
            </header>
          )}

          {/* The route boundary replaces the page, taking the sidebar and the
              header with it. The shell is rendered outside this boundary, so a
              render failure in the transcript costs only the
              conversation column, and the same two recovery actions stay in
              reach. A throw from this page's own hooks still reaches
              app/chat/error.tsx, which renders the identical notice. */}
          <ChatConversationBoundary homeHref={surfaceRootHref}>
            {turnFailureNotice.placement === 'banner' && (
              <div
                role="alert"
                aria-live="polite"
                className="flex shrink-0 items-start justify-between gap-3 border-b border-border bg-muted px-4 py-2 text-sm"
              >
                <span className="min-w-0 flex-1 break-words font-medium text-danger-text">
                  {turnFailureNotice.message}
                </span>
                {(retryableTurnId || retryableCardResumeMessageId) && (
                  <button
                    type="button"
                    onClick={() => {
                      setChatError(null);
                      void handleRegenerateMessage(
                        (retryableTurnId ?? retryableCardResumeMessageId)!,
                      );
                    }}
                    className="shrink-0 rounded-md border border-border px-2 py-1 text-xs font-semibold text-danger transition-colors hover:bg-muted"
                  >
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setChatError(null)}
                  className="rounded-md p-1 text-danger transition-colors hover:bg-muted"
                  aria-label="Dismiss chat error"
                >
                  <XIcon className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {displayedImageTranscriptRecoveries.map((recovery) => (
              <ImageTranscriptRecoveryNotice
                key={recovery.assistantMessageId}
                phase={recovery.phase}
                resultKind={recovery.phase === 'result' ? recovery.kind : undefined}
                retrying={recovery.status === 'retrying'}
                onRetry={() => handleRetryImageTranscriptRecovery(recovery)}
                onDismiss={() => removeImageTranscriptRecovery(recovery.assistantMessageId)}
              />
            ))}

            {/* Notification permission banner · shown during long generations */}
            {showNotifBanner && (
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--chat-border-subtle)] bg-muted px-4 py-2 text-sm">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 shrink-0 text-warning-text" aria-hidden="true" />
                  <span className="text-[var(--chat-text-secondary)]">
                    Get notified when the response is ready.
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRequestNotifPermission()}
                    className="rounded-md bg-warning-fill px-3 py-1 text-xs font-medium text-warning-on-fill transition-opacity hover:opacity-90"
                  >
                    Enable
                  </button>
                  <button
                    type="button"
                    onClick={handleDismissNotifBanner}
                    className="text-[var(--chat-text-muted)] hover:text-[var(--chat-text-secondary)]"
                    aria-label="Dismiss notification prompt"
                  >
                    <XIcon className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            {/* One column for the empty home, the loading state and the transcript.
                The composer is a single node in it, so the first message does not
                remount it and the transcript above it. */}
            <div
              className={cn(
                'flex min-h-0 flex-1 flex-col',
                isEmptyChat &&
                  'items-center gap-6 overflow-y-auto overscroll-contain [scrollbar-width:thin]',
                // Voice keeps ChatGPT's order: captions, the orb, then the
                // composer on the bottom edge, never a block floating mid-screen.
                isEmptyChat && (voiceModeActive ? 'justify-end pb-4' : 'justify-center-safe'),
                isEmptyChat &&
                  !voiceModeActive &&
                  'max-md:pb-[env(safe-area-inset-bottom,0px)] max-md:[&>*]:mt-auto',
              )}
            >
              {failedConversationLoad ? (
                <ChatFailureNotice
                  error={new Error(failedConversationLoad.message)}
                  onRetry={retryConversationLoad}
                  homeHref={surfaceRootHref}
                />
              ) : isConversationTranscriptPending ? (
                <div className="min-h-0 flex-1 overflow-hidden">
                  <ChatLoadingState className="w-full" />
                </div>
              ) : isEmptyChat ? (
                !compact && !voiceModeActive ? (
                  threadAgent ? (
                    <AgentThreadIntro agent={threadAgent} onStarter={setComposerPrefill} />
                  ) : (
                    <GreetingBanner showWorkspace />
                  )
                ) : null
              ) : (
                <div
                  className={cn(
                    'min-h-0 flex-1 overflow-hidden',
                    voiceFocusMode && VOICE_FOCUS_FADE_CLASS,
                  )}
                >
                  {/* Provide the manual tool-approval resolver to per-message
                    approval cards (MessageBubble consumes it via context). */}
                  <ApprovalDockProvider value={approvalDock}>
                    <ToolApprovalProvider value={resolveToolApproval}>
                      <ToolInputProvider value={resolveToolInput}>
                        <MessageInlineEditProvider value={messageInlineEdit}>
                          <InteractiveCardResumeProvider value={resumeInteractiveCardTurn}>
                            <ResearchRunControlsProvider value={researchRunControls}>
                              <AnswerUiFollowUpProvider value={sendAnswerUiFollowUp}>
                                <ProjectAnswerSaveProvider value={projectAnswerSave}>
                                  <ConversationMailSendScope
                                    conversationId={mailScopeConversationId({
                                      conversationId: displayedConversationId ?? null,
                                      keptOnDevice:
                                        temporaryChatActive ||
                                        localModelSelection !== null ||
                                        conversationHoldsLocalTurns(displayedMessages),
                                      savedOnServer:
                                        Boolean(urlConversationId) ||
                                        displayedConversation !== null,
                                    })}
                                  >
                                    <ChatMessageList
                                      messages={chatMessages}
                                      transcriptPatch={chatMessageProjection.patch}
                                      currentTier={currentTier}
                                      conversationId={displayedConversationId}
                                      isLoading={isLoading && !isStreaming}
                                      isUserTyping={isUserTyping}
                                      onRegenerate={handleRegenerateMessage}
                                      onScheduleTurn={handleScheduleTurn}
                                      onRetryResearch={handleRetryResearch}
                                      onResearchPlanDecision={handleResearchPlanDecision}
                                      onAgiWorkPlanDecision={handleAgiWorkPlanDecision}
                                      retryingResearchMessageId={retryingResearchMessageId}
                                      onContinue={handleContinueMessage}
                                      onEdit={handleEditMessage}
                                      onFenceEdit={handleFenceEdit}
                                      onDelete={handleDeleteMessage}
                                      onDeleteVariant={handleDeleteVariant}
                                      countVariantFollowers={countVariantFollowers}
                                      onReact={handleReactMessage}
                                      onPin={handlePinMessage}
                                      branchGroupsByMessageId={branchGroupsByMessageId}
                                      branchingMessageId={branchingMessageId}
                                      onBranch={createBranch}
                                      onSwitchBranch={switchBranch}
                                      variantInfoByMessageId={variantInfoByMessageId}
                                      onSelectVariant={handleSelectVariant}
                                      activeLeafId={activeLeafId}
                                      variantAnchorMessageId={variantAnchorMessageId}
                                      jumpToMessageId={highlightMessageId}
                                      isConversationStreaming={isStreaming}
                                      onRegenerateImage={handleRegenerateImageInPlace}
                                      onResumeVideo={handleResumeVideo}
                                      onRetryVideo={handleRetryVideo}
                                      onSendMessage={setComposerPrefill}
                                      onSubmitPrompt={handleSubmitPrompt}
                                      onPaywallUpgrade={handlePaywallRecovery}
                                      onPaywallDismiss={handlePaywallDismiss}
                                      onRegenerateWithModel={handleRegenerateWithModel}
                                      regenerateModelOptions={regenerateModelOptions}
                                      turnErrorActive={turnErrorNotice !== null}
                                      temporaryChat={temporaryChatActive}
                                      transcriptHeader={continuedFromHeader}
                                    />
                                  </ConversationMailSendScope>
                                </ProjectAnswerSaveProvider>
                              </AnswerUiFollowUpProvider>
                            </ResearchRunControlsProvider>
                          </InteractiveCardResumeProvider>
                        </MessageInlineEditProvider>
                      </ToolInputProvider>
                    </ToolApprovalProvider>
                  </ApprovalDockProvider>
                </div>
              )}
              {!isConversationTranscriptPending && (
                <div
                  className={
                    isEmptyChat
                      ? 'w-full'
                      : 'shrink-0 pb-4 max-md:pb-[env(safe-area-inset-bottom,0px)]'
                  }
                >
                  <div
                    className={cn(
                      'mx-auto w-full max-w-3xl px-gutter-compact',
                      usageLineHangs && 'relative',
                    )}
                  >
                    {isEmptyChat && isNarrowViewport && (
                      <div className="mb-3 flex flex-col gap-6 empty:hidden">
                        {emptyStateExtras}
                      </div>
                    )}
                    {unavailableModelNotice}
                    <AgiWorkAutonomyNotice
                      active={Boolean(composerToggles?.taskRerun) || isAgiWorkConversation}
                      onReviewApprovals={handleReviewApprovals}
                    />
                    {studyModeIndicator}
                    {isEmptyChat && continuedFromHeader}
                    {!isEmptyChat && contextWindowFullNotice}
                    {!isEmptyChat && turnErrorNoticeElement}
                    {usageBanner}
                    {voiceModeActive && approvalQuestion ? (
                      <div className="mb-3">{approvalQuestion}</div>
                    ) : null}
                    {voiceModeActive ? (
                      <VoiceModeSurface
                        variant={
                          isEmptyChat ? VOICE_SURFACE_VARIANT.empty : VOICE_SURFACE_VARIANT.chat
                        }
                        {...voiceSurfaceProps}
                      />
                    ) : (
                      <ChatComposerNew
                        onSend={handleComposerSend}
                        onEnterVoiceMode={voiceManaged ? enterVoiceSession : undefined}
                        conversationId={displayedConversationId}
                        {...(threadAgent ? {} : { councilBlockedReason })}
                        onStop={handleStopGeneration}
                        showMistakesReminder={
                          !isEmptyChat && displayedMessages.some((m) => m.role === 'user')
                        }
                        onSteerQueuedMessage={handleSteerQueuedMessage}
                        {...(threadAgent ? { agentRedirect: { agentName: threadAgent.name } } : {})}
                        isLoading={isLoading}
                        awaitingApproval={approvalWaiting || inputWaiting}
                        question={approvalQuestion}
                        isGenerating={isStreaming || imageTurnActive}
                        councilAtWork={councilAtWork}
                        unsettledCouncils={unsettledCouncils}
                        placeholder={
                          studyPlaceholder ??
                          (threadAgent
                            ? `Message ${threadAgent.name}`
                            : t(isEmptyChat ? 'chat:placeholderEmpty' : 'chat:placeholder'))
                        }
                        onEditLastMessage={isEmptyChat ? undefined : editLastUserMessage}
                        prefillText={composerPrefill}
                        onPrefillConsumed={handleComposerPrefillConsumed}
                        starterRequest={starterRequest}
                        draftReplacement={draftConflict.replacement}
                        onDraftReplacementApplied={draftConflict.consumeReplacement}
                        onTypingChange={handleTypingChange}
                        clearSignal={composerClearSignal}
                        droppedFiles={restoredAttachments}
                        onDroppedFilesConsumed={handleRestoredAttachmentsConsumed}
                        attachmentUploadAttempt={attachmentUploadAttempt}
                        onRetryAttachmentUpload={handleRetryAttachmentUpload}
                        onRemoveAttachmentUpload={handleRemoveAttachmentUpload}
                        resolveAttachmentStaging={resolveAttachmentStaging}
                        emptyState={isEmptyChat}
                        sendPreviewPresentation={sendPreviewPresentation}
                        onUpgradeRequest={handleOpenUpgradeDialog}
                        fastModeDisabledByWorkspace={fastModeDisabledByWorkspace}
                        onModelChange={handleConversationModelChange}
                        onGenerateImage={handleGenerateImage}
                        onGenerateVideo={handleGenerateVideo}
                        projectPicker={composerProjectPicker}
                        chatSlashActions={chatSlashActions}
                        onSetTemporaryChat={handleSetTemporaryChat}
                        onEndTemporaryChat={deleteConversation}
                        freeTrial={{
                          enabled: isWebsiteFreeTrial,
                          limitReached: freeUsageLimitReached,
                        }}
                        {...(cloudUsageBlock ? { usageBlock: cloudUsageBlock } : {})}
                        suppressAutoFocus={!isEmptyChat && Boolean(highlightMessageId)}
                      />
                    )}
                    {isEmptyChat && !isNarrowViewport && emptyStateExtras}
                    {usageLineHangs && (
                      <div className="absolute inset-x-0 top-full px-gutter-compact pt-4 empty:hidden">
                        {usageLine}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </ChatConversationBoundary>
        </div>
        {!compact && showWorkSession && activeSecondaryPanel === 'work' && (
          <WorkSessionPanel
            messages={displayedMessages}
            open={workSessionPanelOpen}
            onClose={() => setWorkSessionPanelOpen(false)}
            agiWork={isAgiWorkConversation}
            {...(detachablePanels.available
              ? { windowControls: detachablePanels.inlineControls('work') }
              : {})}
          />
        )}
        {detachablePanels.available && showWorkSession && (
          <PanelWindowPortal panel="work">
            <WorkSessionPanel
              messages={displayedMessages}
              open
              onClose={() => detachablePanels.close('work')}
              agiWork={isAgiWorkConversation}
              windowControls={detachablePanels.detachedControls('work')}
            />
          </PanelWindowPortal>
        )}
        {!compact && voiceModeActive && (
          <VoiceActivityPanel
            open={Boolean(voiceActivityMessageId)}
            activity={voiceActivity}
            onClose={() => setVoiceActivityMessageId(null)}
          />
        )}
        {!compact && activeSecondaryPanel === 'research' && (
          <ResearchPanel
            {...(isStreaming
              ? {}
              : { onAskFollowUp: handleResearchFollowUp, onRunAgain: handleResearchRunAgain })}
            {...(detachablePanels.available
              ? { windowControls: detachablePanels.inlineControls('research') }
              : {})}
          />
        )}
        {detachablePanels.available && (
          <PanelWindowPortal panel="research">
            <ResearchPanel
              {...(isStreaming
                ? {}
                : { onAskFollowUp: handleResearchFollowUp, onRunAgain: handleResearchRunAgain })}
              onClose={() => detachablePanels.close('research')}
              windowControls={detachablePanels.detachedControls('research')}
            />
          </PanelWindowPortal>
        )}
        {!compact && activeSecondaryPanel === 'council' && <CouncilPanel />}
        {!compact && <ArtifactPanelMemory />}
        {!compact && activeSecondaryPanel === 'artifacts' && (
          <ArtifactsPanel onRequestEdits={handleArtifactEditRequest} />
        )}
        {!compact && activeSecondaryPanel === 'agent' && threadAgent ? (
          <AgentThreadPanel agentId={threadAgent.id} onClose={() => setAgentPanelOpen(false)} />
        ) : null}
        {!compact && activeSecondaryPanel === 'sources' && conversationProject ? (
          <ProjectSourcesPanel
            projectId={conversationProject.id}
            projectName={conversationProject.name}
            access={projectSourceAccess(conversationProject)}
            onClose={() => setProjectSourcesOpen(false)}
          />
        ) : null}
      </div>
      <CreateProjectDialog
        open={createProjectOpen}
        onOpenChange={setCreateProjectOpen}
        onCreated={
          createProjectFromComposer ? (project) => setActiveProject(project.id) : undefined
        }
      />
      {upgradeDialogs}
      <ShareConversationDialog
        key={displayedConversationId ?? 'empty-conversation'}
        open={shareDialogOpen && !temporaryChatActive}
        onOpenChange={setShareDialogOpen}
        conversationTitle={activeConversationTitle}
        conversationId={displayedConversationId}
        conversationLoadError={failedConversationLoad?.message ?? null}
      />
      <ConversationInstructionsDialog
        open={instructionsDialogOpen}
        instructions={displayedConversation?.instructions ?? ''}
        onOpenChange={setInstructionsDialogOpen}
        onSave={handleSaveConversationInstructions}
      />
      <EnhancedExportDialog
        open={exportDialogOpen}
        onOpenChange={setExportDialogOpen}
        session={exportSession}
        messages={exportMessages}
      />
      {projectForSettings && (
        <ProjectSettingsDialog
          open={Boolean(projectSettingsId)}
          onOpenChange={(open) => {
            if (!open) setProjectSettingsId(null);
          }}
          project={projectForSettings}
          onUpdate={(id, updates) => updateProjectInStore(id, updates)}
          onDuplicated={refreshProjects}
          onDelete={(id) => {
            removeProjectFromStore(id);
            setProjectSettingsId(null);
          }}
        />
      )}
      <NamedProviderNoticeDialog
        notice={
          pendingProviderNotice?.send && !pendingProviderNotice.send.session.isCurrent()
            ? null
            : (pendingProviderNotice?.notice ?? null)
        }
        alternativeName={
          availableModels.find((model) => model.id === getBestAutoModeForTier(subscriptionTier))
            ?.name
        }
        onAccept={handleAcceptProviderNotice}
        onUseAlternative={
          pendingProviderNotice?.offersAuto ? handleUseAutoInsteadOfProvider : undefined
        }
        onClose={handleDeclineProviderNotice}
      />
      {pendingByokHandoff && (
        <LocalByokHandoffDialog
          open={Boolean(pendingByokHandoff)}
          targetProviderLabel={getByokTargetProviderLabel(activeModelId)}
          candidates={pendingByokHandoff.candidates}
          selectedContextIds={selectedHandoffContextIds}
          preview={handoffPreview}
          isBuilding={isBuildingHandoff}
          error={handoffError}
          onOpenChange={(open) => {
            if (!open) closeHandoffDialog();
          }}
          onToggleContext={handleToggleHandoffContext}
          onConfirm={handleConfirmHandoff}
        />
      )}
      <TimeFocusReminder userId={userId} onLeave={() => router.push('/')} />
    </div>
  );
}
