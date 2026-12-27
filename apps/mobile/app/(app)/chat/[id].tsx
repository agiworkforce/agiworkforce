import {
  attachmentFromPickedDocument,
  runComposerAttachmentPick,
} from '@/src/features/chat/utils/runComposerAttachmentPick';
import { photoSelectionLimitForPlan } from '@/src/features/chat/utils/photoSelectionLimit';
import { attachmentLimitsFor } from '@/src/features/chat/utils/attachmentValidation';
import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { Button } from '@/components/ui/Button';
import type { Attachment } from '@/src/features/chat/components/AttachmentPreview';
import { useEffect, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isImageGenerationChat, turnEndedCleanly } from '@/stores/chat/conversationTurnState';
import { noteBannerModelSwitch, setLocalActiveLeaf } from '@/stores/chat/chatExecutionStore';
import { View, KeyboardAvoidingView, Alert, Keyboard, Linking } from 'react-native';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useFocusEffect, useNavigation } from 'expo-router';
import { FolderOpen, MoreHorizontal, WifiOff, SquarePen, X } from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import type BottomSheet from '@gorhom/bottom-sheet';
import { MessageList } from '@/src/features/chat/components/MessageList';
import type { ResearchPlanDecision } from '@/src/features/chat/components/research/ResearchRunCard';
import {
  CouncilReportSheet,
  councilReferenceOf,
  isOpenCouncil,
  startCouncilTurn,
  useCouncilChat,
  useCouncilComposerStore,
  type ArmedCouncil,
} from '@/src/features/council';
import type { ResearchPlanChoices } from '@/src/features/chat/utils/researchPlanChoices';
import type { ResearchStep } from '@agiworkforce/types';
import { Composer } from '@/src/features/chat/components/Composer/Composer';
import {
  QuotedReplyBar,
  quotedReplyAuthor,
  quotedReplyText,
} from '@/src/features/chat/components/QuotedReplyBar';
import { trackProductEvent } from '@/services/productAnalytics';
import { useReplyNoticeFocus } from '@/services/conversationFocus';
import { ContextWarningChip } from '@/src/features/chat/components/ContextWarningChip';
import { ContextWindowFullCard } from '@/src/features/chat/components/ContextWindowFullCard';
import { ContinuedFromDivider } from '@/src/features/chat/components/ContinuedFromDivider';
import {
  CONTEXT_FULL_COPY,
  contextWindowFullState,
  threadHoldsLocalOrOwnKeyMessages,
  planRefusesFullChats,
  refusedTurnDraft,
} from '@/src/features/chat/contextWindowFull';
import {
  ConversationContinuationError,
  continueConversationWithSummary,
} from '@/src/features/chat/services/conversationContinuation';
import { NATIVE_PURCHASES_AVAILABLE } from '@/src/features/billing/nativePurchaseAvailability';
import {
  dispatchHandedOffSend,
  resolveOnAcceptedSend,
} from '@/src/features/chat/utils/sendDispatch';
import { confirmShareConversation } from '@/src/features/shared-links/shareConversation';
import { useMobileSkillSelectionStore } from '@/src/features/skills/selectionStore';
import { selectedSkillTools } from '@/stores/chat/skillTurnOptions';
import { hasEditableImage, serverEditsImages } from '@/stores/chat/imageEditSupport';
import { useImageEditModelIds } from '@/stores/chat/imageEditAdmissions';
import { PAST_CHAT_HIGHLIGHT_PARAM } from '@/src/features/chat/utils/referenceCitations';
import type { ToolApprovalDecisionValue } from '@agiworkforce/cloud-contracts';
import { HEADER_TEXT_SCALE_LIMIT } from '@/src/ui/theme/tokens';
import { ComposerApprovalModeControl } from '@/src/features/chat/components/ComposerApprovalModeControl';
import {
  EMPTY_VARIANT_INFO,
  RESPONSE_RATING_SEND_FAILED,
  resolveLeafForSibling,
  sameVariantInfoMap,
  variantInfoByMessage,
  type VariantInfoByMessageId,
} from '@agiworkforce/cloud-contracts';
import { managedCloudChat } from '@/services/managedCloudChat';
import { strandedLeafRecovery } from '@/src/features/chat/utils/strandedLeaf';
import { ModeSwitchModal, type AppMode } from '@/src/features/chat/components/ModeSwitchModal';
import { AddToChatSheet } from '@/src/features/chat/components/AddToChatSheet';
import { useComposerAttachmentHandoff } from '@/src/features/chat/useComposerAttachmentHandoff';
import { StyleSelector } from '@/src/features/chat/components/StyleSelector';
import { readClipboardImageAttachment } from '@/src/features/media/clipboard-image';
import { ProjectSelectorBar } from '@/src/features/chat/components/ProjectSelectorBar';
import { StudyModeBanner } from '@/src/features/study/StudyModeBanner';
import {
  cachedFollowUpSuggestions,
  FollowUpSuggestions,
  type FollowUpFallbackTurn,
} from '@/src/features/chat/components/FollowUpSuggestions';
import { retiredModelNotice } from '@/src/features/model-picker/retirement';
import { refreshPublishedArtifactAudiences } from '@/src/features/chat/services/artifactPublishing';
import { buildAgiWorkGoalInput } from '@/src/features/tasks/agiWorkGoal';
import { ConversationExportSheet } from '@/src/features/chat/components/ConversationExportSheet';
import { ContextDetailsSheet } from '@/src/features/chat/components/ContextDetailsSheet';
import {
  IN_FLIGHT_TURN_STALLED_MESSAGE,
  IN_FLIGHT_TURN_WAITING_MESSAGE,
  lastAnswerLiveRun,
  useInFlightTurnRecovery,
} from '@/src/features/chat/inFlightTurnRecovery';
import { PaywallBottomSheet } from '@/src/features/chat/components/PaywallBottomSheet';
import { ModelPickerSheet } from '@/src/features/model-picker/components/ModelPickerSheet';
import {
  VoiceOnboardingSheet,
  type VoiceOnboardingMode,
} from '@/src/features/voice/components/VoiceOnboardingSheet';
import { VoicePickerSheet } from '@/src/features/voice/components/VoicePickerSheet';
import { VoiceInlineBar } from '@/src/features/voice/components/VoiceInlineBar';
import { LiveVoiceComposer } from '@/src/features/voice/components/LiveVoiceComposer';
import { liveVoiceModeUnavailableReason } from '@/src/features/voice/services/liveVoiceAvailability';
import { takeVoiceStart } from '@/src/features/voice/voiceStartHandoff';
import { onDeviceRecognizerGuaranteed } from '@/src/features/voice/services/voiceInput';
import { CAPABILITY_SWITCHED_OFF_BODY, useCapability } from '@/src/lib/Capabilities';
import { useKeyboardSafeComposer } from '@/src/features/chat/chrome/keyboardSafeComposer';
import {
  RenameConversationModal,
  useConversationActions,
} from '@/src/features/conversation-actions';
import {
  hasUnavailableWebSearch,
  peekConversationSend,
  takeConversationSend,
} from '@agiworkforce/client-runtime';
import { useVoiceConversation } from '@/src/features/voice/hooks/useVoiceConversation';
import { showVoiceCaptureFailureAlert } from '@/src/features/voice/components/voicePermissionAlert';
import { classifyVoiceFailure } from '@/src/features/voice/services/voiceFailure';
import { useVoiceOutputOwner } from '@/src/features/voice/hooks/useVoiceOutputOwner';
import type { DraftProvenance } from '@/src/features/chat/draftStore';
import type { ComposerSendOutcome } from '@/src/features/chat/components/ChatInput';
import { draftIdentityKey } from '@/src/features/chat/draftIdentity';
import { useVoiceAttachments } from '@/src/features/voice/hooks/useVoiceAttachments';
import { useFocusBoundVisibility } from '@/src/features/voice/hooks/useInlineVoiceBar';
import { useOpeningVoiceTurn } from '@/src/features/voice/hooks/useOpeningVoiceTurn';
import { speechSettings } from '@/src/features/voice/services/speechSettings';
import {
  createMessageIdSet,
  findNewAssistantResponse,
} from '@/src/features/voice/utils/assistantResponse';
import { Text } from '@/components/ui/Text';
import {
  LOCAL_NO_MODEL_MESSAGE,
  paywallErrorStateFromApiError,
  useChatExecutionStore,
  useChatStore,
  type PaywallErrorState,
} from '@/stores/chatStore';
import { useModelStore } from '@/src/features/model-picker/store';
import { ProjectSourcesButton } from '@/src/features/projects/components/ProjectSourcesButton';
import { useWaitlistStore } from '@/src/features/waitlist';
import { ModelTierWarningBanner } from '@/src/features/chat/components/ModelTierWarningBanner';
import { TemporaryChatBanner } from '@/src/features/chat/components/TemporaryChatBanner';
import { SendErrorBanner } from '@/src/features/chat/components/SendErrorBanner';
import { contentColumn } from '@/src/shared/layout/contentColumn';
import { ProviderConsentBanner } from '@/src/features/chat/components/ProviderConsentBanner';
import { MessageSkeleton } from '@/src/features/chat/components/MessageSkeleton';
import { PendingSendBubble } from '@/src/features/chat/components/PendingSendBubble';
import {
  classifyManagedQuotaErrorCode,
  formatUsageResetIn,
  managedQuotaResetAt,
  summarizeSendPreview,
  type ProviderMode,
  type SendPreviewInput,
} from '@agiworkforce/types';
import { UsageLimitBanner } from '@/src/features/chat/components/UsageLimitBanner';
import { useWorkUsageLimit } from '@/src/features/chat/hooks/useWorkUsageLimit';
import {
  DEFAULT_CLOUD_MODEL_ID,
  DEFAULT_LOCAL_MODEL_ID,
  getDefaultCloudModelIdForTier,
  isSelectableModelIdForAccess,
  getShortDisplayName,
} from '@/src/features/model-picker/service';
import { isCapabilityRequestable, useTierStore } from '@/src/features/billing/store';
import {
  executionModeForConversation,
  executionModeForSelection,
} from '@/src/features/chat/utils/conversationMode';
import { localModelRecovery } from '@/src/features/chat/utils/localModelRecovery';
import {
  readyLocalModelIdOr,
  useModelInstallStore,
} from '@/src/features/model-picker/installStore';
import { useSystemModelSession } from '@/src/features/model-picker/systemModelAvailability';
import { visibleThreadFor } from '@/src/features/chat/utils/conversationThread';
import { hasUnfinishedRun } from '@/src/features/chat/utils/agentActivity';
import { continuableCloudModel } from '@/src/features/chat/utils/continuableAnswer';
import {
  captureImageAssetsFromCamera,
  imageAssetsToChatAttachments,
  pickImageAssetsFromLibrary,
} from '@/src/features/media/photo-picker';
import {
  PictureMetadataError,
  PICTURE_METADATA_RECOVERY_MESSAGE,
} from '@/src/features/media/image-metadata';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { ResponseRatingError } from '@/stores/chat/responseRatingError';
import {
  deleteCloudMessagesRemote,
  type ResponseRatingDetailsInput,
} from '@/src/features/chat/services/cloudMessageMutations';
import {
  captureCloudAccountEpoch,
  hasCloudAccountOwner,
  isCloudAccountEpochCurrent,
  type CloudAccountEpoch,
} from '@/src/features/auth/services/cloudAccountSession';
import { hasCurrentCloudProviderConsent } from '@/services/providerConsent';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { FEATURES } from '@/lib/v1FeatureFlags';
import { API_URL } from '@/lib/constants';
import { useSettingsStore } from '@/stores/settingsStore';
import { OfflineQueueAdmissionError, offlineQueue } from '@/services/offlineQueue';
import { createMobileCloudAgentRunClient } from '@/services/streaming';
import { ManagedCloudAgentRunReferenceSchema } from '@agiworkforce/cloud-contracts';
import { CLOUD_SIGN_IN_MESSAGE, offersModelSwitch } from '@/services/apiErrors';
import { getMessageStreamErrorMessage } from '@/src/features/chat/utils/messageStreamError';
import { refuseFilteredSend } from '@/src/features/chat/utils/refuseFilteredSend';
import { pickableDocumentMimeTypes } from '@/services/docParser';
import {
  peekImageEditRetry,
  runImageGenerationTurn,
  takeImageEditRetry,
  type ImageEditTurnRequest,
} from '@/src/features/chat/actions/runImageGenerationTurn';
import { runVideoGenerationTurn } from '@/src/features/chat/actions/runVideoGenerationTurn';
import { sharingWithProvidersAllowed } from '@/src/features/chat/actions/mediaGenerationConsent';
import { resolveImageRetryFallback } from '@/src/features/chat/actions/imageRetryFallback';
import {
  MEDIA_JOB_UNREACHABLE_MESSAGE,
  recoverGeneratedMedia,
} from '@/src/features/chat/actions/resumeGeneratedMedia';
import {
  MediaGenerationAdmissionError,
  mediaGenerationFailureMessage,
} from '@/src/features/chat/actions/mediaGenerationError';
import { resolveMobileVideoGenerationRequest } from '@/src/features/chat/actions/resolveMobileVideoGenerationRequest';
import { useChatViewStore } from '@/stores/chat/chatViewStore';
import {
  isTypedPictureRequest,
  resolveMobileImageGenerationRequest,
  type MobileImageGenerationRequestDecision,
} from '@/src/features/chat/actions/resolveMobileImageGenerationRequest';
import { planForTypedPictureRequest } from '@/src/features/chat/actions/typedPicturePlan';
import { isPlanKnown } from '@/src/features/model-picker/planLoad';
import { alertBlockedImageRequest } from '@/src/features/chat/actions/alertBlockedImageRequest';
import {
  freeImageOfferFor,
  FREE_IMAGE_OFFER_UNKNOWN_ALERT,
} from '@/src/features/chat/actions/freeImageOffer';
import { useTheme, radii } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { useProjectStore } from '@/src/features/projects/store';
import { useCloudProjectStore } from '@/stores/projects/cloudProjectStore';
import {
  ProjectChatBackButton,
  openedFromProject,
} from '@/src/features/projects/components/ProjectChatBackButton';
import { clearNewChatProjectScope } from '@/stores/projects/newChatProjectScope';
import { useAuthStore } from '@/src/features/auth/store';
import { beginCloudPostAuthIntent } from '@/src/features/auth/services/postAuthIntent';
import { openNearestDrawer } from '@/src/navigation/openNearestDrawer';
import { DrawerButton } from '@/src/shared/components/DrawerButton';
import { useHeaderWindowInsets } from '@/src/platform/windowControls';
import type { ChatMessage, MessageAttachment } from '@/types/chat';
import {
  captureAccountScopedUiState,
  isAccountScopedUiStateCurrent,
  type AccountScopedUiState,
} from '@/src/features/auth/services/accountScopedUiState';
import { toUserMessage } from '@/services/userMessage';
import { showToast } from '@/src/shared/components/Toast';
import type { ImageAreaEdit } from '@/src/features/image/components/ImageAreaEditor';
import { wholeImageEditRequest, type ImageWholeEdit } from '@/src/features/image/wholeImageEdit';

const PLAN_WAIT_STATUS = 'Loading your plan…';

const STYLE_SHEET_HANDOFF_DELAY_MS = 450;
const PROMPT_COMPOSER_FOCUS_FRAMES = 30;
const EMPTY_CHAT_MESSAGES: ChatMessage[] = [];
const MESSAGE_LOAD_FAILED = 'Messages could not be loaded. Check your connection and retry.';

interface ConversationUiActionScope {
  conversationId: string;
  ownership: AccountScopedUiState;
}

// Every row receives these handlers, so they must keep their identity while a
// turn streams or each finished row re-renders its Markdown per token.
function useRowHandler<Args extends unknown[], Result>(
  handler: (...args: Args) => Result,
): (...args: Args) => Result {
  const latest = useRef(handler);
  useLayoutEffect(() => {
    latest.current = handler;
  });
  return useCallback((...args: Args) => latest.current(...args), []);
}

export default function ChatScreen() {
  const { colors, isDark } = useTheme();
  const pageBackground = isDark ? colors.background : colors.surfaceBase;
  const params = useLocalSearchParams<{
    id: string;
    prompt?: string;
    from?: string;
    [PAST_CHAT_HIGHLIGHT_PARAM]?: string;
  }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const highlightParam = params[PAST_CHAT_HIGHLIGHT_PARAM];
  const highlightMessageId = Array.isArray(highlightParam) ? highlightParam[0] : highlightParam;
  const composerFocusedRef = useRef(false);
  const composerFocusGenerationRef = useRef(0);
  const [screenFocused, setScreenFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      composerFocusGenerationRef.current += 1;
      composerFocusedRef.current = true;
      setScreenFocused(true);
      if (id) useChatViewStore.getState().bindStyleConversation(id);
      return () => {
        composerFocusedRef.current = false;
        composerFocusGenerationRef.current += 1;
        setScreenFocused(false);
        clearNewChatProjectScope();
      };
    }, [id]),
  );
  const initialPrompt = Array.isArray(params.prompt) ? params.prompt[0] : (params.prompt ?? '');
  const router = useRouter();
  const navigation = useNavigation();
  const modelPickerRef = useRef<BottomSheet>(null);
  const [exportSheetVisible, setExportSheetVisible] = useState(false);
  const [contextSheetVisible, setContextSheetVisible] = useState(false);
  const addToChatRef = useRef<BottomSheet>(null);
  const [modelPickerScope, setModelPickerScope] = useState<'local' | 'cloud'>('local');
  const [styleSelectorOpenSignal, setStyleSelectorOpenSignal] = useState(0);
  const [projectPickerOpenSignal, setProjectPickerOpenSignal] = useState(0);
  const chatInputAttachRef = useRef<
    import('@/src/features/chat/components/ChatInput').ChatInputHandle | null
  >(null);
  useComposerAttachmentHandoff(id, chatInputAttachRef);
  const promptFocusedConversationRef = useRef<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!id || !initialPrompt.trim() || promptFocusedConversationRef.current === id) return;
      let framesLeft = PROMPT_COMPOSER_FOCUS_FRAMES;
      let frame = 0;
      const focusComposerOnce = () => {
        const composer = chatInputAttachRef.current;
        if (!composer?.focus) {
          framesLeft -= 1;
          if (framesLeft > 0) frame = requestAnimationFrame(focusComposerOnce);
          return;
        }
        promptFocusedConversationRef.current = id;
        composer.focus();
      };
      frame = requestAnimationFrame(focusComposerOnce);
      return () => cancelAnimationFrame(frame);
    }, [id, initialPrompt]),
  );
  useReplyNoticeFocus(id);
  const [quotedMessage, setQuotedMessage] = useState<ChatMessage | null>(null);
  const quotedMessageScopeRef = useRef<ConversationUiActionScope | null>(null);
  const currentConversationScopeRef = useRef<{
    conversationId: string;
    scope: 'local' | 'cloud';
  } | null>(null);
  const [modeSwitchState, setModeSwitchState] = useState<{
    visible: boolean;
    fromMode: AppMode;
    toMode: AppMode;
    pendingModelId: string;
  }>({ visible: false, fromMode: 'cloud', toMode: 'cloud', pendingModelId: '' });
  const { isOnline, queueSize } = useNetworkStatus();

  const conversationRows = useChatStore((s) =>
    id ? (s.messages[id] ?? EMPTY_CHAT_MESSAGES) : EMPTY_CHAT_MESSAGES,
  );
  const isStreaming = useChatStore((s) => (id ? s.streamingConversationIds.includes(id) : false));
  const isLoadingMessages = useChatStore((s) => s.isLoadingMessages);
  const conversations = useChatStore((s) => s.conversations);
  const loadMessages = useChatStore((s) => s.loadMessages);
  const sendMessage = useChatStore((s) => s.sendMessage);
  const stopStreaming = useChatStore((s) => s.stopStreaming);
  const setCurrentConversationId = useChatStore((s) => s.setCurrentConversationId);
  const deleteMessage = useChatStore((s) => s.deleteMessage);
  const setMessageReaction = useChatStore((s) => s.setMessageReaction);
  const submitResponseRatingDetails = useChatStore((s) => s.submitResponseRatingDetails);
  const rememberFollowUpSuggestions = useChatStore((s) => s.rememberFollowUpSuggestions);
  const retryMessage = useChatStore((s) => s.retryMessage);
  const continueCloudAnswer = useChatStore((s) => s.continueCloudAnswer);
  const resumeResearch = useChatStore((s) => s.resumeResearch);
  const editMessage = useChatStore((s) => s.editMessage);
  const resolveToolApproval = useChatStore((s) => s.resolveToolApproval);
  const setConversationModel = useChatStore((s) => s.setConversationModel);
  const forkConversation = useChatStore((s) => s.forkConversation);
  const messageLoadFailed = useChatStore(
    (s) => id !== undefined && s.messageLoadErrorConversationId === id,
  );
  const missingOnServer = useChatStore((s) => id !== undefined && s.missingConversationId === id);
  const clearMessageLoadError = useChatStore((s) => s.clearMessageLoadError);
  // A chat that could not load while the phone was offline loads again once it
  // is back online, rather than keeping an error over the messages it shows.
  const wasOnlineRef = useRef(isOnline);
  useEffect(() => {
    const cameOnline = isOnline && !wasOnlineRef.current;
    wasOnlineRef.current = isOnline;
    if (cameOnline && messageLoadFailed && id) void loadMessages(id);
  }, [id, isOnline, loadMessages, messageLoadFailed]);
  const deleteConversation = useChatStore((s) => s.deleteConversation);
  const ownsSendFailure = useChatExecutionStore(
    (s) => id !== undefined && s.errorConversationId === id,
  );
  const ownPaywallError = useChatStore((s) => s.paywallError);
  const paywallError = ownsSendFailure ? ownPaywallError : null;
  const clearPaywallError = useChatStore((s) => s.clearPaywallError);
  const ownSendError = useChatStore((s) => s.error);
  const sendError = ownsSendFailure ? ownSendError : null;
  const ownFailureCode = useChatStore((s) => s.failureCode);
  const sendFailureCode = ownsSendFailure ? ownFailureCode : null;
  const ownProviderConsentError = useChatStore((s) => s.providerConsentError);
  const providerConsentError = ownsSendFailure ? ownProviderConsentError : null;
  const ownFreeCapacityError = useChatStore((s) => s.freeCapacityError);
  const freeCapacityError = ownsSendFailure ? ownFreeCapacityError : null;
  const ownErrorRetry = useChatExecutionStore((s) => s.errorRetry);
  const sendErrorRetry = ownsSendFailure ? ownErrorRetry : null;
  const clearProviderConsentError = useChatStore((s) => s.clearProviderConsentError);
  const clearError = useCallback(() => {
    if (id) useChatExecutionStore.getState().clearErrorFor(id);
  }, [id]);
  const setSendError = useCallback(
    (message: string, retry: { kind: 'resend' } | null = null) => {
      if (id) useChatExecutionStore.getState().setSendError(message, { conversationId: id, retry });
    },
    [id],
  );
  const setPaywallError = useCallback(
    (state: PaywallErrorState) => {
      if (id) useChatExecutionStore.getState().setPaywallError(state, id);
    },
    [id],
  );
  const [composerHoldsRefusedSend, setComposerHoldsRefusedSend] = useState(false);
  const [composerHasText, setComposerHasText] = useState(false);
  const enqueueOfflineMessage = useChatStore((s) => s.enqueueOfflineMessage);
  const resolveOfflineMessage = useChatStore((s) => s.resolveOfflineMessage);
  const beginImageGeneration = useChatStore((s) => s.beginImageGeneration);
  const completeImageGeneration = useChatStore((s) => s.completeImageGeneration);
  const failImageGeneration = useChatStore((s) => s.failImageGeneration);
  const beginVideoGeneration = useChatStore((s) => s.beginVideoGeneration);
  const updateVideoGenerationProgress = useChatStore((s) => s.updateVideoGenerationProgress);
  const completeVideoGeneration = useChatStore((s) => s.completeVideoGeneration);
  const failVideoGeneration = useChatStore((s) => s.failVideoGeneration);
  const recordVideoGenerationTask = useChatStore((s) => s.recordVideoGenerationTask);
  const isVideoGenerationCancelRequested = useChatStore((s) => s.isVideoGenerationCancelRequested);
  const mediaMode = useChatViewStore((s) => s.mediaMode);
  const videoAspectRatio = useChatViewStore((s) => s.videoAspectRatio);
  const videoResolution = useChatViewStore((s) => s.videoResolution);
  const imageAspectRatio = useChatViewStore((s) => s.imageAspectRatio);
  const imageTransparentBackground = useChatViewStore((s) => s.imageTransparentBackground);
  const videoDurationSecs = useChatViewStore((s) => s.videoDurationSecs);
  const markConversationRead = useChatStore((s) => s.markConversationRead);
  const imageGenerationEnabled = useChatStore((s) => s.features.imageGen);

  const selectedModel = useModelStore((s) => s.selectedModel);
  const subscriptionTier = useTierStore((s) => s.tier);
  const grantedCapabilities = useTierStore((s) => s.grantedCapabilities);
  const clerkUserId = useAuthStore((s) => s.clerkUserId);
  const isClerkSignedIn = useAuthStore((s) => s.isClerkSignedIn);
  const skillSelection = useMobileSkillSelectionStore((s) => s.selection);
  const clearSelectedSkill = useMobileSkillSelectionStore((s) => s.clearSkill);
  const appMode = useChatAppModeStore((s) => s.appMode);

  const setAppMode = useChatAppModeStore((s) => s.setAppMode);

  const conversationActions = useConversationActions();
  const { openActions } = conversationActions;
  const conversation = conversations.find((c) => c.id === id);
  const conversationProjectId = conversation?.projectId ?? null;
  const localConversationProject = useProjectStore((s) =>
    conversationProjectId ? s.projects.find((p) => p.id === conversationProjectId) : undefined,
  );
  const cloudConversationProject = useCloudProjectStore((s) =>
    conversationProjectId
      ? s.projects.find((p) => p.id === conversationProjectId && p.deletedAt === null)
      : undefined,
  );
  // Branches are resolved here rather than in the store so the abandoned turns
  // stay in memory for the pager, and so a conversation that has never branched
  // keeps the very array the store holds.
  const conversationMessages = useMemo(
    () => visibleThreadFor(conversationRows, conversation),
    [conversationRows, conversation],
  );
  const councilChat = useCouncilChat({
    conversationId: id,
    messages: conversationMessages,
    screenFocused,
  });
  const title = conversation?.title ?? 'Chat';
  const conversationExecutionMode = conversation
    ? executionModeForConversation(conversation)
    : executionModeForSelection(selectedModel, appMode);
  const conversationProject =
    conversationExecutionMode === 'cloud' ? cloudConversationProject : localConversationProject;
  const speechOwner = useVoiceOutputOwner(conversationExecutionMode, id ?? 'unavailable');
  const inFlightTurn = useInFlightTurnRecovery({
    conversationId: id,
    isCloud: conversationExecutionMode === 'cloud',
    isStreaming: isStreaming || isLoadingMessages,
    isOnline,
    messages: conversationMessages,
    onFinished: () => {
      if (id) void loadMessages(id);
    },
  });
  const strandedLeafTarget =
    inFlightTurn === 'stalled' && conversationExecutionMode === 'cloud'
      ? strandedLeafRecovery(conversationRows, conversation?.activeLeafMessageId)
      : null;
  // Once the server says nothing runs for the question the leaf sits on, a
  // question that already has answers is a regenerate refused before any
  // output by an older build: the thread goes back to the newest answer, here
  // and for every other device.
  useEffect(() => {
    if (!id || !strandedLeafTarget) return;
    setLocalActiveLeaf(id, strandedLeafTarget);
    managedCloudChat
      .updateConversation(id, { activeLeafMessageId: strandedLeafTarget })
      .catch((error: unknown) => {
        console.warn('[ChatScreen] The restored thread was not saved for other devices:', error);
      });
  }, [id, strandedLeafTarget]);
  const lastAnswerRun = lastAnswerLiveRun({
    isCloud: conversationExecutionMode === 'cloud',
    isStreaming: isStreaming || isLoadingMessages,
    verdict: inFlightTurn,
  });
  const variantInfoRef = useRef<VariantInfoByMessageId>(EMPTY_VARIANT_INFO);
  const variantInfo = useMemo(() => {
    const next = variantInfoByMessage(conversationRows, conversation?.activeLeafMessageId);
    if (sameVariantInfoMap(variantInfoRef.current, next)) return variantInfoRef.current;
    variantInfoRef.current = next;
    return next;
  }, [conversationRows, conversation?.activeLeafMessageId]);

  const sendPreviewInput = useMemo<SendPreviewInput>(
    () => ({
      providerMode: (conversationExecutionMode === 'cloud'
        ? 'ManagedGateway'
        : 'Local') satisfies ProviderMode,
      ...(conversationExecutionMode === 'cloud' ? { destinationHost: new URL(API_URL).host } : {}),
      modelLabel: getShortDisplayName(selectedModel, subscriptionTier),
      modelId: selectedModel,
    }),
    [conversationExecutionMode, selectedModel, subscriptionTier],
  );

  const usageLimit = useWorkUsageLimit({
    metered: conversationExecutionMode === 'cloud' && isClerkSignedIn,
    isStreaming,
    refreshKey: paywallError,
  });
  const usageSnapshot = usageLimit.snapshot;
  const failedTurnRanAsWork = useChatStore((s) => s.failureCode?.work === true);
  const workUsageCardShown =
    conversationExecutionMode === 'cloud' &&
    failedTurnRanAsWork &&
    usageLimit.exhaustedRecovery !== null;
  const paywallPresentation = classifyManagedQuotaErrorCode(paywallError?.code);
  const paywallResetAt =
    paywallPresentation?.showResetTime && usageSnapshot
      ? managedQuotaResetAt(paywallError?.code, {
          usageResetAt: usageSnapshot.usageResetAt,
          sessionResetAt: usageSnapshot.sessionResetAt,
          weeklyResetAt: usageSnapshot.weeklyResetAt,
          flagshipWeeklyResetAt: usageSnapshot.flagshipWeeklyResetAt,
        })
      : null;
  const paywallResetLabel = paywallResetAt ? formatUsageResetIn(paywallResetAt) : null;
  const sendPreviewPresentation = useMemo(
    () => summarizeSendPreview(sendPreviewInput),
    [sendPreviewInput],
  );

  const isConversationActionCurrent = useCallback(
    (action: ConversationUiActionScope | null | undefined) => {
      const current = currentConversationScopeRef.current;
      return Boolean(
        action &&
        current &&
        action.conversationId === current.conversationId &&
        isAccountScopedUiStateCurrent(action.ownership, current.scope),
      );
    },
    [],
  );

  const captureConversationAction = useCallback((): ConversationUiActionScope | null => {
    if (!id) return null;
    const ownership = captureAccountScopedUiState(conversationExecutionMode);
    return ownership ? { conversationId: id, ownership } : null;
  }, [conversationExecutionMode, id]);

  useLayoutEffect(() => {
    currentConversationScopeRef.current = {
      conversationId: id,
      scope: conversationExecutionMode,
    };
    if (quotedMessage && !isConversationActionCurrent(quotedMessageScopeRef.current)) {
      quotedMessageScopeRef.current = null;
      setQuotedMessage(null);
    }
  }, [clerkUserId, conversationExecutionMode, id, isConversationActionCurrent, quotedMessage]);

  const historyLoadRef = useRef<{ conversationId: string; done: Promise<void> } | null>(null);
  const loadHistory = useCallback(
    (conversationId: string) => {
      if (historyLoadRef.current?.conversationId === conversationId) return;
      const done: Promise<void> = Promise.resolve(loadMessages(conversationId)).finally(() => {
        if (historyLoadRef.current?.done === done) historyLoadRef.current = null;
      });
      historyLoadRef.current = { conversationId, done };
    },
    [loadMessages],
  );

  useEffect(() => {
    if (!id) return;
    setCurrentConversationId(id);
    loadHistory(id);
    markConversationRead(id);

    return () => {
      setCurrentConversationId(null);
    };
  }, [id, setCurrentConversationId, loadHistory, markConversationRead]);

  // The drawer keeps this screen mounted, so reopening the same chat after it
  // left the store (archived, then restored) only shows up as a new focus.
  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      const state = useChatStore.getState();
      if (state.messages[id]?.length || state.streamingConversationIds.includes(id)) return;
      loadHistory(id);
    }, [id, loadHistory]),
  );

  const stopSpeaking = useCallback(() => {
    void speechOwner?.stop().catch(() => undefined);
  }, [speechOwner]);

  const handleSend = useCallback(
    (
      text: string,
      attachments?: Attachment[],
      dispatchOptions?: {
        awaitCompletion?: boolean;
        onAccepted?: () => void;
        onConsentDeclined?: () => void;
        council?: ArmedCouncil;
      },
    ): boolean | Promise<boolean> => {
      if (!id) return false;
      stopSpeaking?.();
      if (conversationExecutionMode === 'cloud' && !FEATURES.cloudChat) {
        Alert.alert(
          'AGI Cloud is unavailable in this build',
          'Local Mode is still available on this device.',
        );
        return false;
      }
      if (
        conversationExecutionMode === 'cloud' &&
        hasCloudAccountOwner() &&
        useChatAppModeStore.getState().appMode !== 'cloud'
      ) {
        setAppMode('cloud');
        if (useChatAppModeStore.getState().appMode !== 'cloud') return false;
      }

      let finalText = text;
      const currentQuote =
        quotedMessage && isConversationActionCurrent(quotedMessageScopeRef.current)
          ? quotedMessage
          : null;
      if (quotedMessage && !currentQuote) {
        quotedMessageScopeRef.current = null;
        setQuotedMessage(null);
      }
      const sentQuoteScope = currentQuote ? quotedMessageScopeRef.current : null;
      const clearSentQuote = () => {
        if (!sentQuoteScope || quotedMessageScopeRef.current !== sentQuoteScope) return;
        quotedMessageScopeRef.current = null;
        setQuotedMessage(null);
      };
      if (currentQuote) {
        const quoteLabel = quotedReplyAuthor(currentQuote, subscriptionTier);
        finalText = `> ${quoteLabel}: ${quotedReplyText(currentQuote.content)}\n\n${text}`;
      }

      const trimmedInput = text.trim();
      if (refuseFilteredSend(trimmedInput)) return false;

      if (dispatchOptions?.council && conversationExecutionMode === 'cloud') {
        return startCouncilTurn({
          conversationId: id,
          objective: finalText,
          council: dispatchOptions.council,
          onConsentDeclined: dispatchOptions.onConsentDeclined,
        }).then((result) => {
          if (result.started) {
            useCouncilComposerStore.getState().disarm(id);
            clearError();
            clearSentQuote();
          } else if (result.message) setSendError(result.message, { kind: 'resend' });
          return result.started;
        });
      }

      const videoRequest = resolveMobileVideoGenerationRequest({
        executionMode: conversationExecutionMode,
        text: trimmedInput,
        mediaMode,
        aspectRatio: videoAspectRatio,
        resolution: videoResolution,
        durationSecs: videoDurationSecs,
        subscriptionTier,
        isClerkSignedIn,
        ownerId: clerkUserId,
        grantedCapabilities,
        isOnline,
      });
      if (videoRequest.status === 'blocked') {
        Alert.alert(videoRequest.alert.title, videoRequest.alert.message);
        return false;
      }
      if (videoRequest.status === 'ready') {
        const action = captureConversationAction();
        return sharingWithProvidersAllowed(dispatchOptions?.onConsentDeclined)
          .then((allowed) => {
            if (!allowed || (action && !isConversationActionCurrent(action))) return false;
            let started = false;
            const videoTurn = runVideoGenerationTurn({
              conversationId: id,
              displayText: finalText,
              prompt: videoRequest.prompt,
              model: videoRequest.model,
              aspectRatio: videoRequest.aspectRatio,
              resolution: videoRequest.resolution,
              durationSecs: videoRequest.durationSecs,
              ownerId: videoRequest.ownerId,
              onStarted: () => {
                started = true;
                useChatViewStore.getState().resetMediaChoice('video');
                clearError();
                quotedMessageScopeRef.current = null;
                setQuotedMessage(null);
              },
              begin: beginVideoGeneration,
              taskCreated: recordVideoGenerationTask,
              isCancelRequested: isVideoGenerationCancelRequested,
              progress: updateVideoGenerationProgress,
              complete: completeVideoGeneration,
              fail: failVideoGeneration,
              remove: deleteMessage,
              onPaywall: (error) => {
                setPaywallError(paywallErrorStateFromApiError(error));
              },
              onUnexpectedError: (error) => {
                console.warn('[ChatScreen] Video generation failed:', error);
                setSendError(
                  !started && error instanceof MediaGenerationAdmissionError
                    ? error.userMessage
                    : mediaGenerationFailureMessage('video'),
                );
              },
            });
            if (dispatchOptions?.awaitCompletion) {
              return videoTurn.then((outcome) => outcome.assistantMessageId !== null);
            }
            void videoTurn;
            return started;
          })
          .catch((error: unknown) => {
            console.warn('[ChatScreen] Video generation failed:', error);
            setSendError(mediaGenerationFailureMessage('video'));
            return false;
          });
      }

      const draftCurrentFor = (account: CloudAccountEpoch) => {
        const action = captureConversationAction();
        const focusGeneration = composerFocusGenerationRef.current;
        const imageModel = useChatViewStore.getState().selectedMediaModel.image;
        return () =>
          isCloudAccountEpochCurrent(account) &&
          composerFocusedRef.current &&
          composerFocusGenerationRef.current === focusGeneration &&
          isConversationActionCurrent(action) &&
          useChatViewStore.getState().mediaMode === mediaMode &&
          useChatViewStore.getState().selectedMediaModel.image === imageModel;
      };
      const requestCurrentFor = (account: CloudAccountEpoch) => {
        const draftCurrent = draftCurrentFor(account);
        return () => draftCurrent() && useModelStore.getState().selectedModel === selectedModel;
      };
      const imageRequestInput = {
        executionMode: conversationExecutionMode,
        text: trimmedInput,
        mediaMode,
        selection: selectedModel,
        attachments: attachments ?? [],
        globalImageGenerationEnabled: FEATURES.imageGen,
        imageGenerationEnabled,
        isClerkSignedIn,
        ownerId: clerkUserId,
        isOnline,
        aspectRatio: imageAspectRatio,
        transparentBackground: imageTransparentBackground,
      };
      if (
        isClerkSignedIn &&
        isOnline &&
        !isPlanKnown(useTierStore.getState()) &&
        isTypedPictureRequest({ ...imageRequestInput, subscriptionTier })
      ) {
        const account = captureCloudAccountEpoch();
        if (account && account.ownerId === clerkUserId) {
          // The plan's arrival can change the shown model (the new-chat model comes
          // back, or the thread's own model), so a changed selection does not end it.
          const isDraftCurrent = draftCurrentFor(account);
          const releasePlanWait = useChatExecutionStore.getState().holdForPlan(id, finalText);
          return planForTypedPictureRequest()
            .finally(releasePlanWait)
            .then((plan) => {
              if (!isDraftCurrent()) return false;
              return plan
                ? answerImageRequest(
                    resolveMobileImageGenerationRequest({ ...imageRequestInput, ...plan }),
                    draftCurrentFor,
                  )
                : sendChatTurn({ planNotLoaded: true });
            });
        }
      }
      return answerImageRequest(
        resolveMobileImageGenerationRequest({
          ...imageRequestInput,
          subscriptionTier,
          grantedCapabilities,
        }),
      );

      function answerImageRequest(
        imageRequest: MobileImageGenerationRequestDecision,
        currentFor: (account: CloudAccountEpoch) => () => boolean = requestCurrentFor,
      ): boolean | Promise<boolean> {
        if (imageRequest.status === 'blocked') {
          if (imageRequest.code !== 'plan_required' || !imageRequest.prompt) {
            alertBlockedImageRequest(imageRequest);
            return false;
          }
          const account = captureCloudAccountEpoch();
          if (!account || account.ownerId !== clerkUserId) {
            Alert.alert(
              FREE_IMAGE_OFFER_UNKNOWN_ALERT.title,
              FREE_IMAGE_OFFER_UNKNOWN_ALERT.message,
            );
            return false;
          }
          const isRequestCurrent = currentFor(account);
          return freeImageOfferFor(imageRequest, account).then(async (offer) => {
            if (!isRequestCurrent()) return false;
            if (offer.status === 'chat') return sendChatTurn();
            if (offer.status !== 'offered') {
              if (offer.status === 'unknown') {
                Alert.alert(
                  FREE_IMAGE_OFFER_UNKNOWN_ALERT.title,
                  FREE_IMAGE_OFFER_UNKNOWN_ALERT.message,
                );
              } else {
                alertBlockedImageRequest(imageRequest);
              }
              return false;
            }
            const onAccepted = () => {
              if (!isRequestCurrent()) return;
              clearError();
              quotedMessageScopeRef.current = null;
              setQuotedMessage(null);
            };
            if (dispatchOptions?.awaitCompletion) {
              return sendMessage(id, offer.prompt, offer.model, undefined, { onAccepted });
            }
            return resolveOnAcceptedSend(
              (accepted) =>
                sendMessage(id, offer.prompt, offer.model, undefined, {
                  onAccepted: () => {
                    onAccepted();
                    accepted();
                  },
                }),
              () => {
                if (isRequestCurrent())
                  setSendError('Image request could not be sent. Please try again.');
              },
            );
          });
        }
        if (imageRequest.status === 'ready') {
          const action = captureConversationAction();
          return sharingWithProvidersAllowed(dispatchOptions?.onConsentDeclined)
            .then((allowed) => {
              if (!allowed || (action && !isConversationActionCurrent(action))) return false;
              let started = false;
              const imageTurn = runImageGenerationTurn({
                conversationId: id,
                displayText: finalText,
                prompt: imageRequest.prompt,
                model: imageRequest.model,
                aspectRatio: imageRequest.aspectRatio,
                transparentBackground: imageRequest.transparentBackground,
                operation: imageRequest.operation,
                sourceImage: imageRequest.sourceImage,
                referenceImages: imageRequest.referenceImages,
                ownerId: imageRequest.ownerId,
                onStarted: () => {
                  started = true;
                  useChatViewStore.getState().resetMediaChoice('image');
                  clearError();
                  quotedMessageScopeRef.current = null;
                  setQuotedMessage(null);
                  dispatchOptions?.onAccepted?.();
                },
                begin: beginImageGeneration,
                complete: completeImageGeneration,
                fail: failImageGeneration,
                remove: deleteMessage,
                onPaywall: (error) => {
                  setPaywallError(paywallErrorStateFromApiError(error));
                },
                onUnexpectedError: (error) => {
                  console.warn('[ChatScreen] Image generation failed:', error);
                  setSendError(
                    !started && error instanceof MediaGenerationAdmissionError
                      ? error.userMessage
                      : mediaGenerationFailureMessage('image'),
                  );
                },
              });
              if (dispatchOptions?.awaitCompletion) {
                return imageTurn.then((outcome) => outcome.assistantMessageId !== null);
              }
              void imageTurn;
              return started;
            })
            .catch((error: unknown) => {
              console.warn('[ChatScreen] Image generation failed:', error);
              setSendError(mediaGenerationFailureMessage('image'));
              return false;
            });
        }

        return sendChatTurn();
      }

      // The ordinary send, declared here so the media branches above stay ahead of it in
      // the source and the free image offer can still end in it.
      function sendChatTurn(plan?: { planNotLoaded: true }): boolean | Promise<boolean> {
        const skillNameForTurn =
          conversationExecutionMode === 'cloud' &&
          clerkUserId &&
          skillSelection?.ownerId === clerkUserId
            ? skillSelection.name
            : undefined;

        if (!isOnline && conversationExecutionMode === 'cloud') {
          if (attachments?.length) {
            Alert.alert(
              'Connect to send attachments',
              'Attachments cannot be queued offline. Your message and files are still in the composer. Reconnect and send again.',
            );
            return false;
          }
          if (conversation?.temporary) {
            Alert.alert(
              'Connect to send in a temporary chat',
              'Send this message after reconnecting. Your draft is still in the composer.',
            );
            return false;
          }
          if (!clerkUserId) {
            Alert.alert(
              'Sign in to queue this message',
              'AGI Cloud messages are tied to your account and cannot be queued without an active session.',
            );
            return false;
          }
          let entry;
          try {
            entry = offlineQueue.enqueue({
              conversationId: id,
              content: finalText,
              model: selectedModel,
              ...(skillNameForTurn ? { skillName: skillNameForTurn } : {}),
              provenance: { scope: 'cloud', ownerId: clerkUserId },
            });
          } catch (error) {
            if (error instanceof OfflineQueueAdmissionError) {
              if (error.reason === 'queue-full') {
                Alert.alert(
                  'Offline queue is full',
                  'Your message is still in the composer. Try again after some queued messages have gone through.',
                );
              } else {
                Alert.alert(
                  'Could not save the message offline',
                  'Your message is still in the composer. Reconnect and try again.',
                );
              }
            } else {
              Alert.alert(
                'Account changed',
                'This Cloud message was not queued because the active account changed. Please try again.',
              );
            }
            return false;
          }
          enqueueOfflineMessage(id, finalText, selectedModel, entry.id);
          clearSentQuote();
          if (skillNameForTurn) clearSelectedSkill();
          return true;
        }

        const sendOptions = {
          ...(skillNameForTurn
            ? { skillName: skillNameForTurn, skillTools: selectedSkillTools(skillSelection) }
            : {}),
          ...(dispatchOptions?.onConsentDeclined
            ? { onConsentDeclined: dispatchOptions.onConsentDeclined }
            : {}),
          ...plan,
        };

        if (dispatchOptions?.awaitCompletion) {
          return sendMessage(id, finalText, selectedModel, attachments, {
            ...sendOptions,
            onAccepted: () => {
              clearSentQuote();
              dispatchOptions.onAccepted?.();
            },
          })
            .then((accepted) => {
              if (accepted) clearSentQuote();
              if (accepted && skillNameForTurn) clearSelectedSkill();
              return accepted;
            })
            .catch((err: unknown) => {
              console.warn('[ChatScreen] sendMessage rejected:', err);
              setSendError('Message could not be sent. Please try again.', { kind: 'resend' });
              return false;
            });
        }
        return resolveOnAcceptedSend(
          (onAccepted) =>
            sendMessage(id, finalText, selectedModel, attachments, {
              ...sendOptions,
              onAccepted,
            }),
          (err) => {
            console.warn('[ChatScreen] sendMessage rejected:', err);
            setSendError('Message could not be sent. Please try again.', { kind: 'resend' });
          },
        ).then((accepted) => {
          if (accepted) clearSentQuote();
          if (accepted && skillNameForTurn) clearSelectedSkill();
          return accepted;
        });
      }
    },
    [
      id,
      conversationExecutionMode,
      conversation?.temporary,
      selectedModel,
      subscriptionTier,
      grantedCapabilities,
      imageGenerationEnabled,
      imageTransparentBackground,
      videoDurationSecs,
      isClerkSignedIn,
      sendMessage,
      beginImageGeneration,
      completeImageGeneration,
      failImageGeneration,
      beginVideoGeneration,
      recordVideoGenerationTask,
      isVideoGenerationCancelRequested,
      updateVideoGenerationProgress,
      completeVideoGeneration,
      failVideoGeneration,
      mediaMode,
      deleteMessage,
      setPaywallError,
      setSendError,
      clearError,
      stopSpeaking,
      quotedMessage,
      isConversationActionCurrent,
      captureConversationAction,
      isOnline,
      clerkUserId,
      skillSelection,
      clearSelectedSkill,
      enqueueOfflineMessage,
      imageAspectRatio,
      videoAspectRatio,
      videoResolution,
      setAppMode,
    ],
  );

  // A call the person did not end (the app left the screen, the session
  // closed, a limit) says so in the thread, or returning shows only a composer.
  const [liveVoiceEndedNotice, setLiveVoiceEndedNotice] = useState<string | null>(null);
  const handleComposerSend = useCallback(
    async (
      text: string,
      attachments?: Attachment[],
      council?: ArmedCouncil,
    ): Promise<ComposerSendOutcome> => {
      setLiveVoiceEndedNotice(null);
      let declined = false;
      const accepted = await handleSend(text, attachments, {
        ...(council ? { council } : {}),
        onConsentDeclined: () => {
          declined = true;
        },
      });
      return !accepted && declined ? 'declined' : accepted;
    },
    [handleSend],
  );

  const handleFollowUp = useRowHandler((prompt: string) => {
    if (useChatExecutionStore.getState().planWait?.conversationId === id) return;
    void handleSend(prompt);
  });

  const pendingSendText = id && isLoadingMessages ? peekConversationSend(id) : null;
  const planWait = useChatExecutionStore((s) => s.planWait);
  const heldForPlan = planWait !== null && planWait.conversationId === id ? planWait : null;

  useEffect(() => {
    if (!id || isStreaming || councilChat.busy || isLoadingMessages) return;
    const handedOff = takeConversationSend(id);
    if (!handedOff) return;
    void dispatchHandedOffSend(handedOff, handleSend, (text) =>
      chatInputAttachRef.current?.restoreText?.(text),
    );
  }, [councilChat.busy, handleSend, id, isLoadingMessages, isStreaming]);

  const handleStop = useCallback(() => {
    trackProductEvent('generation_stopped');
    stopStreaming();
  }, [stopStreaming]);

  const [resumingResearchMessageId, setResumingResearchMessageId] = useState<string | null>(null);

  const runResearchDecision = useCallback(
    async (
      messageId: string,
      decision: 'start' | 'cancel' | 'retry',
      steps?: ResearchStep[],
      choices?: ResearchPlanChoices,
      answers?: string,
    ) => {
      if (!id) return;
      if (decision === 'cancel') {
        await resumeResearch(id, messageId, decision);
        return;
      }
      setResumingResearchMessageId(messageId);
      try {
        await resumeResearch(id, messageId, decision, steps, choices, answers);
      } finally {
        setResumingResearchMessageId(null);
      }
    },
    [id, resumeResearch],
  );

  const handleResearchPlanDecision = useCallback(
    (messageId: string, decision: ResearchPlanDecision) => {
      if (decision === 'cancel') void runResearchDecision(messageId, 'cancel');
      else
        void runResearchDecision(
          messageId,
          'start',
          decision.steps,
          decision.choices,
          decision.answers,
        );
    },
    [runResearchDecision],
  );

  const handleRetryResearch = useCallback(
    (messageId: string) => {
      void runResearchDecision(messageId, 'retry');
    },
    [runResearchDecision],
  );

  const handlePauseResearch = useRowHandler(async (messageId: string): Promise<boolean> => {
    const reference = ManagedCloudAgentRunReferenceSchema.safeParse(
      conversationMessages.find((message) => message.id === messageId)?.metadata?.cloudAgentRun,
    );
    if (!reference.success) {
      setSendError('This research cannot be paused. Stop it instead to keep what it found.');
      return false;
    }
    try {
      await createMobileCloudAgentRunClient(undefined, {
        organizationId: conversation?.organizationId,
      }).pauseRun(reference.data.runId);
      return true;
    } catch {
      setSendError('Could not pause this research. It is still running.');
      return false;
    }
  });

  const resolveAppMode = useCallback(
    (modelId: string): AppMode => {
      return executionModeForSelection(modelId, conversationExecutionMode);
    },
    [conversationExecutionMode],
  );

  const retryWithModelRef = useRef<string | null>(null);

  const handleOpenModelPicker = useCallback(
    (scope?: 'local' | 'cloud') => {
      retryWithModelRef.current = null;
      setModelPickerScope(scope ?? conversationExecutionMode);
      setModelPickerOpenSignal((value) => value + 1);
      modelPickerRef.current?.snapToIndex(0);
    },
    [conversationExecutionMode],
  );
  const handleChooseModel = useCallback(() => handleOpenModelPicker(), [handleOpenModelPicker]);

  useEffect(() => {
    if (conversationExecutionMode !== 'cloud' || !isClerkSignedIn) return;
    refreshPublishedArtifactAudiences().catch((error: unknown) => {
      console.warn('[ChatScreen] publication states unavailable', error);
    });
  }, [clerkUserId, conversationExecutionMode, id, isClerkSignedIn]);

  const cloudUnlocked = useWaitlistStore((s) => s.cloudUnlocked);
  const cloudModeWrittenFor = useRef<string | null>(null);
  const failedSystemModelIds = useSystemModelSession((state) => state.failedModelIds);

  useEffect(() => {
    if (!conversation || !screenFocused) return;
    // A Cloud write without the permission asks the person, so it is made once
    // per conversation, never again on each focus after they said Not now.
    const asksForCloud = conversationExecutionMode === 'cloud' && !hasCurrentCloudProviderConsent();
    if (!asksForCloud || cloudModeWrittenFor.current !== conversation.id) {
      setAppMode(conversationExecutionMode);
    }
    cloudModeWrittenFor.current = conversationExecutionMode === 'cloud' ? conversation.id : null;
    const currentModel = useModelStore.getState().selectedModel;
    const fitsConversation = (modelId: string | null | undefined): modelId is string =>
      Boolean(modelId) &&
      executionModeForSelection(modelId as string, conversationExecutionMode) ===
        conversationExecutionMode &&
      (conversationExecutionMode === 'local'
        ? !failedSystemModelIds.includes(modelId as string)
        : isSelectableModelIdForAccess(modelId as string, cloudUnlocked, subscriptionTier));
    const preferredModel = fitsConversation(conversation.model)
      ? conversation.model
      : fitsConversation(currentModel)
        ? currentModel
        : conversationExecutionMode === 'cloud'
          ? (getDefaultCloudModelIdForTier(subscriptionTier) ?? DEFAULT_CLOUD_MODEL_ID)
          : readyLocalModelIdOr(DEFAULT_LOCAL_MODEL_ID);

    if (!preferredModel) return;
    if (conversationExecutionMode === 'cloud' && !cloudUnlocked) return;
    if (useModelStore.getState().selectedModel !== preferredModel) {
      useModelStore.getState().showConversationModel(preferredModel);
    }
  }, [
    cloudUnlocked,
    conversation,
    conversationExecutionMode,
    failedSystemModelIds,
    screenFocused,
    setAppMode,
    subscriptionTier,
  ]);

  const installedModelIds = useModelInstallStore((state) => state.installedModelIds);
  const readySystemModelIds = useModelInstallStore((state) => state.readySystemModelIds);
  const [dismissedLocalFailure, setDismissedLocalFailure] = useState<string | null>(null);
  const latestMessage = conversationMessages.at(-1);
  const replyFailure =
    latestMessage?.role === 'assistant' && !latestMessage.isStreaming
      ? getMessageStreamErrorMessage(latestMessage)
      : undefined;
  const replyModel = latestMessage?.model ?? conversation?.model;
  const retainedLocalFailure =
    conversationExecutionMode === 'local' &&
    replyFailure &&
    replyModel &&
    failedSystemModelIds.includes(replyModel) &&
    dismissedLocalFailure !== latestMessage?.id
      ? replyFailure
      : null;
  const visibleSendError = sendError ?? retainedLocalFailure;
  const failedReply =
    replyFailure && visibleSendError?.startsWith(replyFailure) ? latestMessage : undefined;
  const recoveryModelId = (failedReply && replyModel) || selectedModel;

  const localRecovery = useMemo(
    () =>
      localModelRecovery({
        executionMode: conversationExecutionMode,
        isNoLocalModelError:
          visibleSendError === LOCAL_NO_MODEL_MESSAGE ||
          (Boolean(visibleSendError) && failedSystemModelIds.includes(recoveryModelId)),
        selectedModelId: recoveryModelId,
        installedModelIds,
        readySystemModelIds,
        displayNameFor: (modelId) => getShortDisplayName(modelId, subscriptionTier),
      }),
    [
      conversationExecutionMode,
      failedSystemModelIds,
      installedModelIds,
      readySystemModelIds,
      recoveryModelId,
      visibleSendError,
      subscriptionTier,
    ],
  );

  const localRecoveryAction = useMemo(() => {
    if (!localRecovery) return null;
    return {
      label: localRecovery.label,
      onPress: () => {
        if (localRecovery.kind === 'open-models') {
          router.push('/(app)/models' as Parameters<typeof router.push>[0]);
          return;
        }
        const modelId = localRecovery.modelId;
        if (!id || !modelId) return;
        void setConversationModel(id, modelId);
        useModelStore.getState().showConversationModel(modelId);
        clearError();
        if (sendErrorRetry?.kind === 'resend') {
          chatInputAttachRef.current?.focus?.();
          return;
        }
        const lastUser = [...conversationMessages]
          .reverse()
          .find((message) => message.role === 'user');
        const target =
          failedReply?.id ??
          (sendErrorRetry?.kind === 'regenerate' ? sendErrorRetry.messageId : lastUser?.id);
        if (target) retryMessage(id, target, modelId);
      },
    };
  }, [
    clearError,
    conversationMessages,
    failedReply,
    id,
    localRecovery,
    retryMessage,
    router,
    sendErrorRetry,
    setConversationModel,
  ]);

  const handleOpenCloudSignIn = useCallback(() => {
    router.push(beginCloudPostAuthIntent());
  }, [router]);

  const failureShownInTurn = failedReply !== undefined;
  const dismissSendError = useCallback(() => {
    if (failedReply && localRecovery) setDismissedLocalFailure(failedReply.id);
    clearError();
  }, [clearError, failedReply, localRecovery]);

  const sendRecoveryAction = useMemo(() => {
    if (localRecoveryAction) return localRecoveryAction;
    if (sendError === CLOUD_SIGN_IN_MESSAGE) {
      return {
        label: 'Sign in',
        onPress: () => {
          clearError();
          handleOpenCloudSignIn();
        },
      };
    }
    if (
      !failureShownInTurn &&
      sendFailureCode &&
      sendFailureCode.message === sendError &&
      offersModelSwitch(sendFailureCode.code)
    ) {
      return {
        label: 'Switch model',
        onPress: () => {
          clearError();
          if (id) noteBannerModelSwitch(id);
          handleOpenModelPicker();
        },
      };
    }
    return null;
  }, [
    clearError,
    failureShownInTurn,
    handleOpenCloudSignIn,
    handleOpenModelPicker,
    id,
    localRecoveryAction,
    sendError,
    sendFailureCode,
  ]);

  const handleRetryWithModel = useCallback(
    (messageId: string) => {
      setModelPickerScope(conversationExecutionMode);
      setModelPickerOpenSignal((value) => value + 1);
      modelPickerRef.current?.snapToIndex(0);
      retryWithModelRef.current = messageId;
    },
    [conversationExecutionMode],
  );

  const branchingRef = useRef(false);
  const handleBranchFromMessage = useCallback(
    async (messageId: string) => {
      if (!id || branchingRef.current) return;
      branchingRef.current = true;
      try {
        const branchId = await forkConversation(id, {
          forkPointMessageId: messageId,
          title: `${title} (branch)`,
        });
        showToast('Conversation branch created');
        router.push(`/(app)/chat/${branchId}` as Parameters<typeof router.push>[0]);
      } catch (error) {
        Alert.alert(
          'Could not create conversation branch',
          toUserMessage(
            error,
            conversationExecutionMode === 'cloud'
              ? 'Check your connection and try again.'
              : 'Try again.',
          ),
        );
      } finally {
        branchingRef.current = false;
      }
    },
    [conversationExecutionMode, forkConversation, id, router, title],
  );

  const [dismissedStallFor, setDismissedStallFor] = useState<string | null>(null);
  const handleRetryStalledTurn = useCallback(() => {
    const stalled = conversationMessages[conversationMessages.length - 1];
    if (!id || (stalled?.role !== 'user' && stalled?.role !== 'assistant')) return;
    retryMessage(id, stalled.id);
  }, [conversationMessages, id, retryMessage]);
  const stalledNoticeDismissed =
    inFlightTurn === 'stalled' &&
    dismissedStallFor !== null &&
    dismissedStallFor === conversationMessages[conversationMessages.length - 1]?.id;
  const turnErrorShown = Boolean(
    sendError || paywallError || providerConsentError || freeCapacityError,
  );
  const stalledNoticeHidden = stalledNoticeDismissed || turnErrorShown;
  const inFlightNoticeShown =
    inFlightTurn === 'running' ||
    (inFlightTurn === 'waiting' && !turnErrorShown) ||
    (inFlightTurn === 'stalled' && !stalledNoticeHidden);
  const retiredNotice = retiredModelNotice(conversation?.model, subscriptionTier);
  const retiredNoticeKey = `${id ?? ''}:${conversation?.model ?? ''}`;
  const [dismissedRetiredNotice, setDismissedRetiredNotice] = useState<string | null>(null);
  const showRetiredNotice = retiredNotice !== null && dismissedRetiredNotice !== retiredNoticeKey;
  const lastMessage = conversationMessages[conversationMessages.length - 1];
  const followUpTarget =
    conversationExecutionMode === 'cloud' &&
    !conversation?.temporary &&
    !isStreaming &&
    !sendError &&
    lastMessage?.role === 'assistant' &&
    !lastMessage.isStreaming &&
    lastMessage.content.trim().length > 0 &&
    !lastMessage.metadata?.research &&
    !isOpenCouncil(councilReferenceOf(lastMessage)) &&
    turnEndedCleanly(lastMessage)
      ? lastMessage.id
      : null;
  const followUpMetadata = followUpTarget ? lastMessage?.metadata : undefined;
  const followUpFallbackTurn = useMemo<FollowUpFallbackTurn | undefined>(() => {
    if (!followUpTarget || !lastMessage) return undefined;
    const lastUser = [...conversationMessages].reverse().find((m) => m.role === 'user');
    return {
      assistantContent: lastMessage.content,
      ...(lastUser ? { userContent: lastUser.content } : {}),
      messageCount: conversationMessages.length,
    };
  }, [followUpTarget, lastMessage, conversationMessages]);
  const followUpSearchUnavailable = followUpTarget
    ? hasUnavailableWebSearch(lastMessage?.metadata?.['agentActivity'])
    : false;
  const storedFollowUps = useMemo(
    () => cachedFollowUpSuggestions(followUpMetadata),
    [followUpMetadata],
  );
  const handleFollowUpsFetched = useCallback(
    (messageId: string, suggestions: string[]) => {
      if (id) rememberFollowUpSuggestions(id, messageId, suggestions);
    },
    [id, rememberFollowUpSuggestions],
  );

  const handleScheduleMessage = useCallback(
    (messageId: string) => {
      const source = conversationMessages.find((message) => message.id === messageId);
      if (!source?.content.trim()) return;
      router.push({
        pathname: '/(app)/schedules/create',
        params: {
          prompt: source.content,
          ...(source.model ? { model: source.model } : {}),
        },
      });
    },
    [conversationMessages, router],
  );

  const handleModelSelect = useCallback(
    (newModelId: string) => {
      const retryTarget = retryWithModelRef.current;
      retryWithModelRef.current = null;
      const hasMessages = conversationMessages.length > 0;
      const nextMode = resolveAppMode(newModelId);
      if (!hasMessages) {
        setAppMode(nextMode === 'cloud' ? 'cloud' : 'local');
        if (id && nextMode === conversationExecutionMode) {
          void setConversationModel(id, newModelId);
        }
        useModelStore.getState().showConversationModel(newModelId);
        modelPickerRef.current?.close();
        return;
      }

      const currentMode = conversationExecutionMode;

      if (currentMode !== nextMode) {
        modelPickerRef.current?.close();
        setModeSwitchState({
          visible: true,
          fromMode: currentMode,
          toMode: nextMode,
          pendingModelId: newModelId,
        });
        return;
      }

      if (id) void setConversationModel(id, newModelId);
      useModelStore.getState().showConversationModel(newModelId);
      modelPickerRef.current?.close();
      if (id && retryTarget) {
        stopSpeaking();
        trackProductEvent('response_regenerated');
        retryMessage(id, retryTarget, newModelId);
      }
    },
    [
      conversationExecutionMode,
      conversationMessages.length,
      id,
      resolveAppMode,
      retryMessage,
      setAppMode,
      setConversationModel,
      stopSpeaking,
    ],
  );

  const handleModeSwitchConfirm = useCallback(async () => {
    const nextModelId = modeSwitchState.pendingModelId;
    if (!nextModelId) return;

    useModelStore.getState().showConversationModel(nextModelId);
    setAppMode(modeSwitchState.toMode === 'cloud' ? 'cloud' : 'local');
    setModeSwitchState((s) => ({ ...s, visible: false }));
  }, [modeSwitchState.pendingModelId, modeSwitchState.toMode, setAppMode]);

  const handleModeSwitchCancel = useCallback(() => {
    setModeSwitchState((s) => ({ ...s, visible: false }));
  }, []);

  const handleOpenAddToChat = useCallback(() => {
    addToChatRef.current?.snapToIndex(0);
  }, []);

  const handleOpenStyleSelector = useCallback(() => {
    addToChatRef.current?.close();
    setTimeout(() => {
      setStyleSelectorOpenSignal((value) => value + 1);
    }, STYLE_SHEET_HANDOFF_DELAY_MS);
  }, []);

  const handlePaywallChooseModel = useCallback(() => {
    setTimeout(() => {
      handleOpenModelPicker('cloud');
    }, STYLE_SHEET_HANDOFF_DELAY_MS);
  }, [handleOpenModelPicker]);

  const handleSheetProjectPicker = useCallback(() => {
    addToChatRef.current?.close();
    setTimeout(() => {
      setProjectPickerOpenSignal((value) => value + 1);
    }, STYLE_SHEET_HANDOFF_DELAY_MS);
  }, []);

  const [voiceInlineVisible, setVoiceInlineVisible] = useFocusBoundVisibility(id ?? '');
  const composerDraftProvenance: DraftProvenance | undefined =
    conversationExecutionMode === 'local'
      ? { scope: 'local' }
      : clerkUserId
        ? { scope: 'cloud', ownerId: clerkUserId }
        : undefined;
  const voiceAttachments = useVoiceAttachments({
    active: voiceInlineVisible,
    scopeKey: draftIdentityKey(id ?? '', composerDraftProvenance),
    composerRef: chatInputAttachRef,
    onRelease: (items) => chatInputAttachRef.current?.addAttachments(items),
  });
  const { activeTarget: activeAttachTarget, beginSend: beginVoiceAttachmentSend } =
    voiceAttachments;

  const handleSheetCamera = useCallback(async () => {
    const operation = activeAttachTarget()?.captureAttachmentOperation(conversationExecutionMode);
    await runComposerAttachmentPick(
      operation,
      async (scope, onPicked) => {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (!scope.isCurrent()) return [];
        if (status !== 'granted') {
          Alert.alert(
            'Camera Access',
            'Camera permission is required to take photos. Allow it in Settings to attach a photo.',
            [
              { text: 'Not now', style: 'cancel' },
              {
                text: 'Open Settings',
                onPress: () => {
                  if (scope.isCurrent()) void Linking.openSettings();
                },
              },
            ],
          );
          return [];
        }
        const assets = await captureImageAssetsFromCamera({ onPicked });
        return scope.isCurrent() ? imageAssetsToChatAttachments(assets, 'cam') : [];
      },
      (error) => {
        Alert.alert(
          'Camera',
          error instanceof PictureMetadataError
            ? PICTURE_METADATA_RECOVERY_MESSAGE
            : 'Could not open the camera. Please try again.',
        );
      },
    );
  }, [activeAttachTarget, conversationExecutionMode]);

  const handleSheetPasteImage = useCallback(async () => {
    const operation = activeAttachTarget()?.captureAttachmentOperation(conversationExecutionMode);
    await runComposerAttachmentPick(
      operation,
      async (scope) => {
        const attachment = await readClipboardImageAttachment();
        if (!scope.isCurrent()) return [];
        if (attachment) return [attachment];
        Alert.alert('Paste image', 'There is no image on the clipboard to paste.');
        return [];
      },
      () => {
        Alert.alert('Paste image', 'The image on the clipboard could not be pasted. Try again.');
      },
    );
  }, [activeAttachTarget, conversationExecutionMode]);

  const handleSheetPhotos = useCallback(async () => {
    const operation = activeAttachTarget()?.captureAttachmentOperation(conversationExecutionMode);
    await runComposerAttachmentPick(
      operation,
      async (scope, onPicked) => {
        const assets = await pickImageAssetsFromLibrary({
          allowsMultipleSelection: true,
          selectionLimit:
            attachmentLimitsFor(conversationExecutionMode, subscriptionTier).filesPerMessage ??
            photoSelectionLimitForPlan(subscriptionTier),
          orderedSelection: true,
          onPicked,
        });
        return scope.isCurrent() ? imageAssetsToChatAttachments(assets) : [];
      },
      (error) => {
        Alert.alert(
          'Photos',
          error instanceof PictureMetadataError
            ? PICTURE_METADATA_RECOVERY_MESSAGE
            : 'Could not open Photos. Please try again.',
        );
      },
    );
  }, [activeAttachTarget, conversationExecutionMode, subscriptionTier]);

  const handleSheetFile = useCallback(async () => {
    const operation = activeAttachTarget()?.captureAttachmentOperation(conversationExecutionMode);
    await runComposerAttachmentPick(
      operation,
      async (scope) => {
        const result = await DocumentPicker.getDocumentAsync({
          type: pickableDocumentMimeTypes(conversationExecutionMode),
          copyToCacheDirectory: true,
          multiple: true,
        });
        if (!scope.isCurrent() || result.canceled) return [];
        return result.assets.map(attachmentFromPickedDocument);
      },
      () => {
        Alert.alert('Error', 'Failed to pick document. Please try again.');
      },
    );
  }, [activeAttachTarget, conversationExecutionMode]);

  const handleSelectVariant = useRowHandler((messageId: string) => {
    if (!id || isStreaming) return;
    const leafId = resolveLeafForSibling(conversationRows, messageId);
    setLocalActiveLeaf(id, leafId);
    if (conversationExecutionMode !== 'cloud') return;
    managedCloudChat.updateConversation(id, { activeLeafMessageId: leafId }).catch((error) => {
      console.warn('[ChatScreen] The chosen version was not saved for other devices:', error);
    });
  });

  const handleOpenSkills = useCallback(() => {
    router.push({
      pathname: '/(app)/skills',
      params: { returnTo: 'composer', ...(id ? { conversationId: id } : {}) },
    } as Parameters<typeof router.push>[0]);
  }, [id, router]);

  const handleAttachFromLibrary = useCallback(
    (attachment: Attachment) => {
      activeAttachTarget()?.addAttachments([attachment]);
    },
    [activeAttachTarget],
  );

  const [refreshing, setRefreshing] = useState(false);
  const [voiceIntroVisible, setVoiceIntroVisible] = useState(false);
  const [voicePickerVisible, setVoicePickerVisible] = useState(false);
  const [liveVoiceVisible, setLiveVoiceVisible] = useFocusBoundVisibility(id ?? '');
  const voiceAllowed = useCapability('canUseVoice');
  const keyboard = useKeyboardSafeComposer('screen');
  const [voiceFallbackReason, setVoiceFallbackReason] = useState<string | null>(null);
  const [modelPickerVisible, setModelPickerVisible] = useState(false);
  const [modelPickerOpenSignal, setModelPickerOpenSignal] = useState(0);
  const handleNewChat = useCallback(() => {
    clearNewChatProjectScope();
    router.push('/(app)' as Parameters<typeof router.push>[0]);
  }, [router]);

  const contextFull = useMemo(
    () =>
      conversationExecutionMode === 'cloud'
        ? contextWindowFullState({
            latestMessage,
            temporary: conversation?.temporary === true,
            planTier: subscriptionTier,
            purchasesAvailable: NATIVE_PURCHASES_AVAILABLE,
            holdsLocalOrOwnKeyMessages: threadHoldsLocalOrOwnKeyMessages(
              conversationMessages,
              conversation?.model,
            ),
          })
        : null,
    [
      conversation?.temporary,
      conversation?.model,
      conversationExecutionMode,
      conversationMessages,
      latestMessage,
      subscriptionTier,
    ],
  );
  // The context-budget hint is measured against the model's window; a plan that
  // refuses a full chat stops at its own smaller cap and shows the card instead.
  const contextHintShown =
    !contextFull &&
    !(conversationExecutionMode === 'cloud' && planRefusesFullChats(subscriptionTier));
  const [continuation, setContinuation] = useState<{
    conversationId: string;
    pending: boolean;
    failure: string | null;
  } | null>(null);
  const ownContinuation = continuation?.conversationId === id ? continuation : null;
  const continuingRef = useRef(false);
  const handleContextFullNewChat = useCallback(async () => {
    if (!id || !contextFull || continuingRef.current) return;
    if (!contextFull.continueWithSummary) {
      handleNewChat();
      return;
    }
    continuingRef.current = true;
    setContinuation({ conversationId: id, pending: true, failure: null });
    const draft = refusedTurnDraft(conversationMessages);
    try {
      const nextId = await continueConversationWithSummary(id, draft ? { draft } : {});
      setContinuation(null);
      router.push({
        pathname: '/(app)/chat/[id]',
        params: { id: nextId, ...(draft ? { prompt: draft } : {}) },
      } as Parameters<typeof router.push>[0]);
    } catch (error) {
      setContinuation({
        conversationId: id,
        pending: false,
        failure:
          error instanceof ConversationContinuationError
            ? error.userMessage
            : CONTEXT_FULL_COPY.summaryFailed,
      });
    } finally {
      continuingRef.current = false;
    }
  }, [contextFull, conversationMessages, handleNewChat, id, router]);
  const handleOpenContinuedFrom = useCallback(
    (conversationId: string) => {
      router.push(`/(app)/chat/${conversationId}` as Parameters<typeof router.push>[0]);
    },
    [router],
  );

  const handleOpenDrawer = useCallback(() => {
    openNearestDrawer(navigation);
  }, [navigation]);
  const headerWindowInsets = useHeaderWindowInsets();

  const handleQuoteReply = useCallback(
    (message: ChatMessage) => {
      const actionScope = captureConversationAction();
      if (!actionScope || !isConversationActionCurrent(actionScope)) return;
      quotedMessageScopeRef.current = actionScope;
      setQuotedMessage(message);
    },
    [captureConversationAction, isConversationActionCurrent],
  );

  const handleDismissQuote = useCallback(() => {
    quotedMessageScopeRef.current = null;
    setQuotedMessage(null);
  }, []);

  const handleRefresh = useCallback(async () => {
    if (!id) return;
    setRefreshing(true);
    await loadMessages(id);
    setRefreshing(false);
  }, [id, loadMessages]);

  const voiceOnboardingMode: VoiceOnboardingMode = useMemo(
    () =>
      liveVoiceModeUnavailableReason({
        executionMode: conversationExecutionMode,
        signedIn: isClerkSignedIn,
      })
        ? 'on-device'
        : 'live',
    [conversationExecutionMode, isClerkSignedIn],
  );
  const voiceModeAvailable = onDeviceRecognizerGuaranteed() || voiceOnboardingMode === 'live';

  const startVoiceMode = useCallback(() => {
    if (!voiceAllowed) {
      Alert.alert('Voice is unavailable', CAPABILITY_SWITCHED_OFF_BODY);
      return;
    }
    const reason = liveVoiceModeUnavailableReason({
      executionMode: conversationExecutionMode,
      signedIn: isClerkSignedIn,
    });
    if (reason && !onDeviceRecognizerGuaranteed()) return;
    setVoiceFallbackReason(reason);
    if (reason) {
      setVoiceInlineVisible(true);
      return;
    }
    setLiveVoiceVisible(true);
  }, [
    conversationExecutionMode,
    isClerkSignedIn,
    setLiveVoiceVisible,
    setVoiceInlineVisible,
    voiceAllowed,
  ]);

  const handleOpenVoiceMode = useCallback(() => {
    if (!voiceModeAvailable) return;
    Keyboard.dismiss();
    if (!useSettingsStore.getState().voiceOnboardingSeen) {
      setVoiceIntroVisible(true);
      return;
    }
    startVoiceMode();
  }, [startVoiceMode, voiceModeAvailable]);

  const handleVoiceIntroContinue = useCallback(() => {
    setVoiceIntroVisible(false);
    setVoicePickerVisible(true);
  }, []);

  const handleVoiceIntroDismiss = useCallback(() => {
    setVoiceIntroVisible(false);
  }, []);

  const handleVoicePickerStart = useCallback(() => {
    setVoicePickerVisible(false);
    startVoiceMode();
  }, [startVoiceMode]);

  const handleVoicePickerDismiss = useCallback(() => {
    setVoicePickerVisible(false);
  }, []);

  const handleExitInlineVoice = useCallback(() => {
    setVoiceInlineVisible(false);
    requestAnimationFrame(() => chatInputAttachRef.current?.focus?.());
  }, [setVoiceInlineVisible]);

  const handleEnsureVoiceConversation = useCallback(async () => id ?? null, [id]);

  const handleVoiceStartWorkTask = useCallback(
    (goal: string) => {
      const agiWorkGoal = buildAgiWorkGoalInput(goal);
      if (!id || !agiWorkGoal || !isCapabilityRequestable('canUseAgiWork')) return false;
      void sendMessage(id, goal, selectedModel, undefined, { workMode: 'agiwork', agiWorkGoal });
      return true;
    },
    [id, selectedModel, sendMessage],
  );

  useEffect(() => {
    if (takeVoiceStart(id)) startVoiceMode();
  }, [id, startVoiceMode]);

  const handleLiveVoiceEnded = useCallback(
    (message: string | null) => {
      setLiveVoiceVisible(false);
      if (message) setVoiceFallbackReason(message);
      setLiveVoiceEndedNotice(message);
    },
    [setLiveVoiceVisible],
  );

  const handleSwitchLiveVoiceToText = useCallback(() => {
    setLiveVoiceVisible(false);
    requestAnimationFrame(() => chatInputAttachRef.current?.focus?.());
  }, [setLiveVoiceVisible]);

  const handleOpenCompare = useCallback(() => {
    router.push('/(app)/compare' as Parameters<typeof router.push>[0]);
  }, [router]);
  const compareAction = conversationExecutionMode === 'cloud' ? handleOpenCompare : undefined;

  const handleOpenExport = useCallback(() => {
    setExportSheetVisible(true);
  }, []);

  const handleVoiceSendMessage = useCallback(
    async (text: string): Promise<string> => {
      if (!id) throw new Error('No conversation');
      stopSpeaking();
      const previousMessageIds = createMessageIdSet(useChatStore.getState().messages[id] ?? []);
      const send = beginVoiceAttachmentSend();
      try {
        const accepted = await handleSend(text, send.attachments, {
          awaitCompletion: true,
          onAccepted: send.markSent,
        });
        if (!accepted) {
          throw new Error(
            useChatStore.getState().error ?? 'Message was not sent. Please try again.',
          );
        }
        return (
          findNewAssistantResponse(
            useChatStore.getState().messages[id] ?? [],
            previousMessageIds,
          ) ?? ''
        );
      } finally {
        send.settle();
      }
    },
    [beginVoiceAttachmentSend, handleSend, id, stopSpeaking],
  );

  const handleDeleteMessage = useCallback(
    (messageId: string) => {
      if (!id) return;
      if (conversationExecutionMode === 'cloud') {
        const accountEpoch = captureCloudAccountEpoch();
        if (!isCloudAccountEpochCurrent(accountEpoch)) return;
        const cloudStore = useChatCloudMessageStore.getState();
        const previous = cloudStore.messages[id];
        const previousLeaf = cloudStore.conversations.find((c) => c.id === id)?.activeLeafMessageId;
        cloudStore.deleteCloudMessage(id, messageId);
        deleteCloudMessagesRemote(id, [messageId], accountEpoch).catch(() => {
          if (!isCloudAccountEpochCurrent(accountEpoch)) return;
          if (previous) {
            useChatCloudMessageStore.getState().setCloudMessages(id, previous);
          }
          if (previousLeaf === messageId) {
            useChatCloudMessageStore
              .getState()
              .patchCloudConversation(id, { activeLeafMessageId: previousLeaf });
          }
          Alert.alert('Could not delete message', 'Check your connection and try again.');
        });
        return;
      }
      deleteMessage(id, messageId);
    },
    [id, deleteMessage, conversationExecutionMode],
  );

  const handleReaction = useCallback(
    (messageId: string, reaction: 'thumbsUp' | 'thumbsDown' | null) => {
      if (!id) return;
      void setMessageReaction(id, messageId, reaction).catch((error: unknown) => {
        Alert.alert(
          'Could not save rating',
          error instanceof ResponseRatingError
            ? error.userMessage
            : toUserMessage(error, 'Check your connection or sign in, then try again.'),
        );
      });
    },
    [id, setMessageReaction],
  );

  const handleSubmitRatingDetails = useCallback(
    async (messageId: string, details: ResponseRatingDetailsInput) => {
      if (!id) throw new ResponseRatingError(RESPONSE_RATING_SEND_FAILED);
      await submitResponseRatingDetails(id, messageId, details);
    },
    [id, submitResponseRatingDetails],
  );

  const runImageEditTurn = useCallback(
    (request: ImageEditTurnRequest, retryOfMessageId?: string) => {
      const action = captureConversationAction();
      void sharingWithProvidersAllowed()
        .then((allowed) => {
          if (!allowed || (action && !isConversationActionCurrent(action))) return;
          if (retryOfMessageId && !takeImageEditRetry(retryOfMessageId, request.ownerId)) return;
          void runImageGenerationTurn({
            ...request,
            begin: beginImageGeneration,
            complete: completeImageGeneration,
            fail: failImageGeneration,
            remove: deleteMessage,
            onPaywall: (error) => setPaywallError(paywallErrorStateFromApiError(error)),
            onUnexpectedError: () => setSendError(mediaGenerationFailureMessage('image')),
          });
        })
        .catch(() => setSendError(mediaGenerationFailureMessage('image')));
    },
    [
      beginImageGeneration,
      captureConversationAction,
      completeImageGeneration,
      deleteMessage,
      failImageGeneration,
      isConversationActionCurrent,
      setPaywallError,
      setSendError,
    ],
  );

  const continuableMessageId = useMemo(() => {
    const lastVisibleMessage = conversationMessages[conversationMessages.length - 1];
    return !isStreaming &&
      conversation &&
      lastVisibleMessage &&
      continuableCloudModel(
        conversation,
        lastVisibleMessage,
        isLoadingMessages && hasUnfinishedRun(lastVisibleMessage) ? 'checking' : inFlightTurn,
      )
      ? lastVisibleMessage.id
      : null;
  }, [conversation, conversationMessages, inFlightTurn, isLoadingMessages, isStreaming]);

  const handleContinueMessage = useCallback(
    (messageId: string) => {
      if (!id) return;
      stopSpeaking();
      void continueCloudAnswer(id, messageId);
    },
    [continueCloudAnswer, id, stopSpeaking],
  );

  const mediaRetriesChecking = useRef(new Set<string>());
  const retryUnlessAlreadyMade = (message: ChatMessage, retry: () => void) => {
    if (!id || mediaRetriesChecking.current.has(message.id)) return;
    mediaRetriesChecking.current.add(message.id);
    const action = captureConversationAction();
    void recoverGeneratedMedia(id, message).then((recovery) => {
      mediaRetriesChecking.current.delete(message.id);
      if (action && !isConversationActionCurrent(action)) return;
      if (recovery === 'none') retry();
      if (recovery === 'unreachable') setSendError(MEDIA_JOB_UNREACHABLE_MESSAGE);
    });
  };

  const handleRetryMessage = useRowHandler((messageId: string) => {
    if (!id) return;
    stopSpeaking();
    const messageIndex = conversationMessages.findIndex((message) => message.id === messageId);
    const target = messageIndex >= 0 ? conversationMessages[messageIndex] : undefined;
    const failedQueueId = target?.queueFailed ? target.offlineQueueId : undefined;
    if (target && failedQueueId) {
      void Promise.resolve(handleSend(target.content))
        .then((accepted) => {
          if (accepted) resolveOfflineMessage(id, failedQueueId);
        })
        .catch((err: unknown) => {
          console.warn('[ChatScreen] Resending a failed queued message failed:', err);
          setSendError('Message could not be sent. Please try again.');
        });
      return;
    }
    if (
      target?.role === 'assistant' &&
      (target.type === 'video' ||
        target.videoGenStatus === 'failed' ||
        target.videoGenStatus === 'timeout' ||
        target.videoGenStatus === 'cancelled')
    ) {
      const original = conversationMessages[messageIndex - 1];
      const prompt = target.videoGenPrompt?.trim() || original?.content.trim();
      if (prompt) {
        retryUnlessAlreadyMade(target, () => {
          void Promise.resolve(
            handleSend(/^\/video(?:\s|$)/i.test(prompt) ? prompt : `/video ${prompt}`),
          );
        });
        return;
      }
    }
    if (
      target?.role === 'assistant' &&
      (target.type === 'image' || target.imageGenStatus === 'failed')
    ) {
      const edit = clerkUserId ? peekImageEditRetry(messageId, clerkUserId) : null;
      if (edit) {
        retryUnlessAlreadyMade(target, () => runImageEditTurn(edit, messageId));
        return;
      }
      const original = conversationMessages[messageIndex - 1];
      if (original?.role === 'user') {
        retryUnlessAlreadyMade(target, () => {
          const fallback = resolveImageRetryFallback(original);
          if (fallback.kind === 'reference_unavailable') {
            setSendError(fallback.message);
            return;
          }
          void Promise.resolve(handleSend(fallback.text));
        });
        return;
      }
    }
    trackProductEvent('response_regenerated');
    retryMessage(id, messageId);
  });

  const retryFailedSend = useMemo(() => {
    if (
      !id ||
      sendError === CLOUD_SIGN_IN_MESSAGE ||
      sendError?.startsWith('The active AGI Cloud account changed')
    ) {
      return undefined;
    }
    if (sendErrorRetry?.kind === 'regenerate') {
      const { messageId } = sendErrorRetry;
      if (!conversationMessages.some((message) => message.id === messageId)) return undefined;
      return () => {
        clearError();
        retryMessage(id, messageId);
      };
    }
    if (sendErrorRetry?.kind === 'resend' && composerHoldsRefusedSend) {
      return () => {
        clearError();
        chatInputAttachRef.current?.retrySend?.();
      };
    }
    return undefined;
  }, [
    clearError,
    composerHoldsRefusedSend,
    conversationMessages,
    id,
    retryMessage,
    sendError,
    sendErrorRetry,
  ]);

  const handleProviderConsentEnabled = useCallback(() => {
    clearProviderConsentError();
    clearError();
    if (!id) return;
    const lastUser = [...conversationMessages].reverse().find((m) => m.role === 'user');
    if (lastUser) retryMessage(id, lastUser.id);
  }, [clearError, clearProviderConsentError, conversationMessages, id, retryMessage]);

  const handleProviderConsentDismiss = useCallback(() => {
    clearProviderConsentError();
    clearError();
  }, [clearError, clearProviderConsentError]);

  const handleEditMessage = useCallback(
    (messageId: string, newContent: string, attachments?: MessageAttachment[]) => {
      if (!id) return false;
      stopSpeaking();
      return editMessage(id, messageId, newContent, attachments);
    },
    [id, editMessage, stopSpeaking],
  );

  const handleResolveToolApproval = useCallback(
    (
      messageId: string,
      toolCallId: string,
      decision: ToolApprovalDecisionValue,
      guidance?: string,
    ) => {
      if (!id) return;
      void resolveToolApproval(id, messageId, toolCallId, decision, guidance);
    },
    [id, resolveToolApproval],
  );

  const handleBack = useCallback(() => {
    stopSpeaking();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(app)' as Parameters<typeof router.replace>[0]);
    }
  }, [router, stopSpeaking]);
  const backToProject = openedFromProject(params.from) && router.canGoBack();

  const mayEditImages =
    conversationExecutionMode === 'cloud' &&
    isClerkSignedIn &&
    FEATURES.imageGen &&
    imageGenerationEnabled &&
    hasEditableImage(conversationMessages);
  const imageEditModelIds = useImageEditModelIds(mayEditImages ? clerkUserId : null);
  const canEditImages = mayEditImages && hasEditableImage(conversationMessages, imageEditModelIds);

  const imageEditTarget = useCallback(
    (message: ChatMessage): { conversationId: string; ownerId: string; model: string } | null => {
      if (!id) return null;
      if (!clerkUserId) {
        Alert.alert('Sign in to edit this image', 'Image edits run in AGI Cloud.');
        return null;
      }
      if (!message.model) {
        Alert.alert(
          'This image cannot be edited',
          'The model that made it is not recorded with it. Describe the change in a new message instead.',
        );
        return null;
      }
      if (!serverEditsImages(message.model, imageEditModelIds)) {
        Alert.alert(
          'This image cannot be edited',
          'The model that made it does not edit images. Describe the change in a new message instead.',
        );
        return null;
      }
      return { conversationId: id, ownerId: clerkUserId, model: message.model };
    },
    [clerkUserId, id, imageEditModelIds],
  );

  const handleEditImageArea = useCallback(
    (message: ChatMessage, edit: ImageAreaEdit) => {
      const target = imageEditTarget(message);
      if (!target) return;
      runImageEditTurn({
        ...target,
        displayText: edit.prompt,
        prompt: edit.prompt,
        operation: 'inpaint',
        sourceImageBase64: edit.sourceBase64,
        maskImageBase64: edit.maskBase64,
      });
    },
    [imageEditTarget, runImageEditTurn],
  );

  const handleEditImage = useCallback(
    (message: ChatMessage, edit: ImageWholeEdit) => {
      const target = imageEditTarget(message);
      if (!target) return;
      runImageEditTurn(wholeImageEditRequest({ edit, ...target }));
    },
    [imageEditTarget, runImageEditTurn],
  );

  const handleDeleteImageConversation = useCallback(() => {
    const actionScope = captureConversationAction();
    if (!id || !actionScope || !isConversationActionCurrent(actionScope)) return;
    void deleteConversation(id).then((deleted) => {
      if (deleted && composerFocusedRef.current && isConversationActionCurrent(actionScope)) {
        handleBack();
      }
    });
  }, [captureConversationAction, deleteConversation, handleBack, id, isConversationActionCurrent]);

  const shareConversationLink = useCallback(
    (actionScope: ConversationUiActionScope) => {
      if (!id || !isConversationActionCurrent(actionScope)) return;
      if (conversation?.temporary) {
        Alert.alert(
          'Save this chat to share it?',
          'Saving moves it into your history like any other chat.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Save chat',
              onPress: () => {
                if (!isConversationActionCurrent(actionScope)) return;
                useChatStore
                  .getState()
                  .keepTemporaryConversation(id)
                  .then(() =>
                    Alert.alert('Chat saved', 'It is in your history. You can share it now.'),
                  )
                  .catch((error: unknown) => {
                    Alert.alert(
                      'This chat could not be saved',
                      toUserMessage(error, 'Try again in a moment.'),
                    );
                  });
              },
            },
          ],
        );
        return;
      }
      confirmShareConversation({
        conversationId: id,
        title,
        modelId: conversation?.model ?? null,
        readMessages: () =>
          conversationMessages.map((message) => ({
            role: message.role,
            content: message.content,
            ...(message.createdAt ? { createdAt: message.createdAt } : {}),
          })),
        isCurrent: () => isConversationActionCurrent(actionScope),
      });
    },
    [conversation, conversationMessages, id, isConversationActionCurrent, title],
  );

  const handleMenuPress = useCallback(() => {
    const actionScope = captureConversationAction();
    if (!id || !actionScope || !isConversationActionCurrent(actionScope)) return;
    const cloud = conversationExecutionMode === 'cloud';
    const whenCurrent = (run: () => void) => () => {
      if (isConversationActionCurrent(actionScope)) run();
    };
    openActions(id, title, {
      extraActions: [
        ...(cloud && conversation?.temporary
          ? [
              {
                key: 'share-temporary',
                label: 'Share link',
                run: () => shareConversationLink(actionScope),
              },
            ]
          : []),
        {
          key: 'export',
          label: 'Export',
          run: whenCurrent(() => setExportSheetVisible(true)),
        },
        {
          key: 'context',
          label: 'What is in context',
          run: whenCurrent(() => setContextSheetVisible(true)),
        },
      ],
      onDeleted: whenCurrent(() => {
        if (composerFocusedRef.current) handleBack();
      }),
      onArchived: whenCurrent(() => {
        if (composerFocusedRef.current) handleBack();
      }),
    });
  }, [
    captureConversationAction,
    conversation?.temporary,
    conversationExecutionMode,
    handleBack,
    id,
    isConversationActionCurrent,
    openActions,
    shareConversationLink,
    title,
  ]);

  const { openingTurn: openingVoiceTurn, onOpeningTurnStarted } = useOpeningVoiceTurn(
    id,
    voiceInlineVisible,
    setVoiceInlineVisible,
  );

  const {
    phase: inlineVoicePhase,
    muted: inlineVoiceMuted,
    audioLevel: inlineVoiceLevel,
    handleMicPress: inlineMicPress,
  } = useVoiceConversation({
    enabled: voiceInlineVisible,
    listenOnEnable: true,
    openingTurn: openingVoiceTurn,
    onOpeningTurnStarted,
    pttMode: false,
    hapticsEnabled: useSettingsStore.getState().hapticsEnabled,
    sendMessage: handleVoiceSendMessage,
    speechOwner,
    speechOptions: speechSettings(),
    onCaptureError: (err) => {
      if (classifyVoiceFailure(err) !== 'no-speech') setVoiceInlineVisible(false);
      showVoiceCaptureFailureAlert(err);
    },
  });

  if (!id) {
    return (
      <SafeAreaView
        className="flex-1 items-center justify-center"
        style={{ backgroundColor: pageBackground }}
      >
        <Text style={{ color: colors.textMuted }}>No conversation selected</Text>
      </SafeAreaView>
    );
  }

  const conversationUnavailable = missingOnServer && conversationMessages.length === 0;

  return (
    <SafeAreaView
      ref={keyboard.screenRef}
      onLayout={keyboard.onScreenLayout}
      className="flex-1"
      style={{ backgroundColor: pageBackground }}
      edges={['top']}
    >
      {/* Android: adjustResize (Expo default softwareKeyboardLayoutMode) already
          resizes the window; stacking behavior="height" on top double-handles
          the keyboard and causes resize jumps. iOS keeps "padding". */}
      <KeyboardAvoidingView
        accessibilityElementsHidden={modelPickerVisible}
        importantForAccessibility={modelPickerVisible ? 'no-hide-descendants' : 'auto'}
        className="flex-1"
        behavior={keyboard.behavior}
        keyboardVerticalOffset={keyboard.keyboardVerticalOffset}
      >
        {/* Chat header: circular hamburger left, circular
            new-chat + menu right -- same pill-chrome language as the home
            tab header (app/(app)/(tabs)/chat.tsx), applied here for the
            in-conversation screen. */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 12,
            ...(headerWindowInsets.leading > 0
              ? { paddingStart: 12 + headerWindowInsets.leading }
              : null),
            ...(headerWindowInsets.trailing > 0
              ? { paddingEnd: 12 + headerWindowInsets.trailing }
              : null),
            height: 48,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
          }}
        >
          {backToProject ? (
            <ProjectChatBackButton
              testID="chat.thread-header.back-to-project"
              projectName={conversationProject?.name}
              onPress={handleBack}
            />
          ) : (
            <DrawerButton
              testID="chat.thread-header.drawer"
              onPress={handleOpenDrawer}
              clearsWindowControls={false}
            />
          )}

          {/* The way back already names the project; otherwise the project
              is one icon, so the chat title keeps the header's width. */}
          {conversationProject && !backToProject ? (
            <Pressable
              testID="chat.thread-header.project"
              onPress={() =>
                router.push({
                  pathname: '/(app)/projects/[id]' as const,
                  params: { id: conversationProject.id },
                })
              }
              style={({ pressed }) => ({
                width: 44,
                height: 44,
                borderRadius: radii.full,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
              })}
              accessibilityLabel={`Project: ${conversationProject.name}. Opens the project.`}
              accessibilityRole="button"
            >
              <FolderOpen size={18} color={colors.teal} />
            </Pressable>
          ) : null}

          <Pressable
            onPress={handleMenuPress}
            disabled={!conversation}
            style={{
              flex: 1,
              minWidth: 44,
              minHeight: 44,
              justifyContent: 'center',
              paddingHorizontal: 4,
            }}
            accessibilityLabel={`${title}. Open conversation menu`}
            accessibilityRole="button"
            accessibilityState={{ disabled: !conversation }}
          >
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={HEADER_TEXT_SCALE_LIMIT}
              style={{
                fontSize: typeScale.callout,
                fontWeight: '600',
                color: colors.textPrimary,
              }}
            >
              {title}
            </Text>
          </Pressable>

          <View style={{ flexDirection: 'row', flexShrink: 0, alignItems: 'center', gap: 4 }}>
            <ProjectSourcesButton projectId={conversation?.projectId} />
            <Pressable
              onPress={handleNewChat}
              style={({ pressed }) => ({
                width: 44,
                height: 44,
                borderRadius: radii.full,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
              })}
              accessibilityLabel="New chat"
              accessibilityRole="button"
            >
              <SquarePen size={18} color={colors.textSecondary} />
            </Pressable>
            <Pressable
              onPress={handleMenuPress}
              disabled={!conversation}
              style={({ pressed }) => ({
                width: 44,
                height: 44,
                borderRadius: radii.full,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
                opacity: conversation ? 1 : 0.4,
              })}
              accessibilityLabel="Conversation menu"
              accessibilityRole="button"
              accessibilityState={{ disabled: !conversation }}
            >
              <MoreHorizontal size={18} color={colors.textSecondary} />
            </Pressable>
          </View>
        </View>

        {!isOnline && conversationExecutionMode === 'cloud' && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              backgroundColor: colors.dangerSurface,
              paddingVertical: 6,
              borderBottomWidth: 1,
              borderBottomColor: colors.dangerBorder,
            }}
          >
            <WifiOff size={12} color={colors.agentError} />
            <Text style={{ fontSize: typeScale.caption, color: colors.agentError }}>
              You're offline, viewing cached conversations
            </Text>
          </View>
        )}

        <TemporaryChatBanner />

        {showRetiredNotice ? (
          <View
            testID="retired-model-notice"
            accessibilityRole="alert"
            style={{
              ...contentColumn('reading'),
              flexDirection: 'row',
              alignItems: 'center',
              paddingLeft: 16,
              gap: 4,
            }}
          >
            <Text style={{ flex: 1, color: colors.agentWarning, fontSize: typeScale.footnote }}>
              {retiredNotice}
            </Text>
            <Pressable
              onPress={handleChooseModel}
              accessibilityRole="button"
              accessibilityLabel="Choose a model"
              style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}
            >
              <Text
                style={{
                  fontSize: typeScale.footnote,
                  fontWeight: '600',
                  color: colors.textPrimary,
                }}
              >
                Choose model
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setDismissedRetiredNotice(retiredNoticeKey)}
              accessibilityRole="button"
              accessibilityLabel="Dismiss"
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <X size={16} color={colors.textSecondary} strokeWidth={2} />
            </Pressable>
          </View>
        ) : null}

        {liveVoiceEndedNotice && !liveVoiceVisible ? (
          <View
            testID="live-voice-ended-notice"
            accessibilityRole="alert"
            style={{
              ...contentColumn('reading'),
              flexDirection: 'row',
              alignItems: 'center',
              paddingLeft: 16,
              gap: 4,
            }}
          >
            <Text style={{ flex: 1, color: colors.textSecondary, fontSize: typeScale.footnote }}>
              {liveVoiceEndedNotice}
            </Text>
            <Pressable
              onPress={() => setLiveVoiceEndedNotice(null)}
              accessibilityRole="button"
              accessibilityLabel="Dismiss"
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <X size={16} color={colors.textSecondary} strokeWidth={2} />
            </Pressable>
          </View>
        ) : null}

        {id && conversationExecutionMode === 'cloud' && !conversation?.temporary ? (
          <StudyModeBanner conversationId={id} />
        ) : null}

        <SendErrorBanner
          error={messageLoadFailed ? MESSAGE_LOAD_FAILED : null}
          onRetry={() => {
            if (id) void loadMessages(id);
          }}
          onDismiss={clearMessageLoadError}
        />

        <View
          testID="chat.thread-frame"
          style={liveVoiceVisible ? { display: 'none' } : { flex: 1, overflow: 'hidden' }}
        >
          {heldForPlan && conversationMessages.length === 0 ? (
            <PendingSendBubble text={heldForPlan.content} status={PLAN_WAIT_STATUS} />
          ) : isLoadingMessages && conversationMessages.length === 0 ? (
            pendingSendText ? (
              <PendingSendBubble text={pendingSendText} />
            ) : (
              <MessageSkeleton />
            )
          ) : conversationUnavailable ? (
            <View
              testID="chat.conversation-unavailable"
              style={{
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 32,
                gap: 12,
              }}
            >
              <Text
                accessibilityRole="header"
                style={{
                  fontSize: typeScale.callout,
                  fontWeight: '600',
                  color: colors.textPrimary,
                  textAlign: 'center',
                }}
              >
                This chat is not available
              </Text>
              <Text
                style={{
                  fontSize: typeScale.footnote,
                  color: colors.textSecondary,
                  textAlign: 'center',
                }}
              >
                It may have been deleted, or it belongs to a different account.
              </Text>
              <Button title="New chat" variant="secondary" onPress={handleNewChat} />
            </View>
          ) : messageLoadFailed && conversationMessages.length === 0 ? (
            <View testID="chat.history-not-loaded" style={{ flex: 1 }} />
          ) : (
            <MessageList
              messages={conversationMessages}
              speechOwner={speechOwner}
              onDeleteMessage={handleDeleteMessage}
              onReaction={handleReaction}
              onSubmitRatingDetails={
                conversationExecutionMode === 'cloud' ? handleSubmitRatingDetails : undefined
              }
              onRetryMessage={handleRetryMessage}
              onRetryWithModel={handleRetryWithModel}
              continuableMessageId={continuableMessageId}
              onContinueMessage={handleContinueMessage}
              onBranch={conversation?.temporary ? undefined : handleBranchFromMessage}
              header={
                conversation?.continuedFrom ? (
                  <ContinuedFromDivider
                    continuedFrom={conversation.continuedFrom}
                    summary={conversation.continuationSummary}
                    onOpenOriginal={handleOpenContinuedFrom}
                  />
                ) : null
              }
              onScheduleMessage={
                conversationExecutionMode === 'cloud' && !conversation?.temporary
                  ? handleScheduleMessage
                  : undefined
              }
              footer={
                followUpTarget && id ? (
                  <FollowUpSuggestions
                    conversationId={id}
                    messageId={followUpTarget}
                    onSelect={handleFollowUp}
                    typing={composerHasText}
                    cached={storedFollowUps}
                    onFetched={handleFollowUpsFetched}
                    fallbackTurn={followUpFallbackTurn}
                    searchUnavailable={followUpSearchUnavailable}
                  />
                ) : null
              }
              onFollowUp={handleFollowUp}
              onEditImageArea={canEditImages ? handleEditImageArea : undefined}
              onEditImage={canEditImages ? handleEditImage : undefined}
              inTemporaryChat={conversation?.temporary === true}
              imageEditModelIds={imageEditModelIds}
              onDeleteImageConversation={
                isImageGenerationChat(conversationMessages)
                  ? handleDeleteImageConversation
                  : undefined
              }
              variantInfoByMessageId={variantInfo}
              onSelectVariant={handleSelectVariant}
              onSwitchModel={handleOpenModelPicker}
              onResearchPlanDecision={handleResearchPlanDecision}
              onRetryResearch={handleRetryResearch}
              onStopResearch={handleStop}
              onPauseResearch={handlePauseResearch}
              resumingResearchMessageId={resumingResearchMessageId}
              onEditMessage={handleEditMessage}
              editAttachmentsSupported
              {...(highlightMessageId ? { highlightMessageId } : {})}
              onRefresh={handleRefresh}
              refreshing={refreshing}
              onQuoteReply={handleQuoteReply}
              onResolveToolApproval={handleResolveToolApproval}
              lastAnswerLiveRun={lastAnswerRun}
            />
          )}
        </View>

        {quotedMessage && <QuotedReplyBar message={quotedMessage} onDismiss={handleDismissQuote} />}

        {/* Context-budget warning. The component computes its own threshold and
            renders null below it, so it is mounted unconditionally, it appears
            only once the thread crosses ~70% of the model's context window. */}
        {heldForPlan && conversationMessages.length > 0 && !liveVoiceVisible ? (
          <View
            accessibilityLiveRegion="polite"
            testID="chat-plan-wait"
            style={{
              ...contentColumn('reading'),
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              paddingHorizontal: 16,
              paddingVertical: 8,
            }}
          >
            <LoadingIndicator size="small" />
            <Text style={{ flex: 1, fontSize: typeScale.footnote, color: colors.textSecondary }}>
              {`${PLAN_WAIT_STATUS} Your message sends when it arrives.`}
            </Text>
          </View>
        ) : null}

        {inFlightNoticeShown && !liveVoiceVisible ? (
          <View
            accessibilityRole={inFlightTurn === 'stalled' ? 'alert' : undefined}
            accessibilityLiveRegion="polite"
            testID="chat-in-flight-turn"
            style={{
              ...contentColumn('reading'),
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              paddingHorizontal: 16,
              paddingVertical: 8,
            }}
          >
            {inFlightTurn !== 'stalled' ? <LoadingIndicator size="small" /> : null}
            <Text
              style={{
                flex: 1,
                fontSize: typeScale.footnote,
                color: inFlightTurn === 'stalled' ? colors.agentError : colors.textSecondary,
              }}
            >
              {inFlightTurn === 'running'
                ? 'Still answering. The reply appears here when it is ready.'
                : inFlightTurn === 'waiting'
                  ? IN_FLIGHT_TURN_WAITING_MESSAGE
                  : IN_FLIGHT_TURN_STALLED_MESSAGE}
            </Text>
            {inFlightTurn === 'stalled' ? (
              <>
                <Pressable
                  onPress={handleRetryStalledTurn}
                  accessibilityRole="button"
                  accessibilityLabel="Retry"
                  style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}
                >
                  <Text
                    style={{
                      fontSize: typeScale.footnote,
                      fontWeight: '600',
                      color: colors.textPrimary,
                    }}
                  >
                    Retry
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setDismissedStallFor(lastMessage?.id ?? null)}
                  accessibilityRole="button"
                  accessibilityLabel="Dismiss"
                  style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
                >
                  <X size={16} color={colors.textSecondary} strokeWidth={2} />
                </Pressable>
              </>
            ) : null}
          </View>
        ) : null}
        {contextHintShown ? (
          <ContextWarningChip
            modelId={selectedModel}
            messages={conversationMessages}
            onStartFreshChat={handleNewChat}
          />
        ) : null}

        <ModelTierWarningBanner onChooseModel={handleChooseModel} />

        <UsageLimitBanner
          warning={workUsageCardShown ? null : usageLimit.warning}
          actionLabel={usageLimit.actionLabel}
          onAction={usageLimit.openRecovery}
          onDismiss={usageLimit.dismissWarning}
        />

        <ProviderConsentBanner
          state={providerConsentError}
          onEnabled={handleProviderConsentEnabled}
          onDismiss={handleProviderConsentDismiss}
        />

        <SendErrorBanner
          error={providerConsentError || contextFull ? null : visibleSendError}
          freeCapacity={providerConsentError ? null : freeCapacityError}
          action={sendRecoveryAction}
          detailShownInTurn={failureShownInTurn}
          onRetry={retryFailedSend}
          onDismiss={dismissSendError}
        />

        {contextFull && !voiceInlineVisible && !liveVoiceVisible ? (
          <ContextWindowFullCard
            state={contextFull}
            pending={ownContinuation?.pending === true}
            failure={ownContinuation?.failure ?? null}
            onNewChat={() => void handleContextFullNewChat()}
            onUpgrade={usageLimit.openRecovery}
          />
        ) : null}

        {/* Composer.
            Hidden in inline voice mode: VoiceInlineBar IS the composer there,
            and rendering both stacked two input rows on screen at once, which
            is neither reference-03 nor what VoiceInlineBar's own docstring
            promises ("the only thing that changes is the composer"). */}
        {voiceInlineVisible || liveVoiceVisible || conversationUnavailable ? null : (
          <Composer
            metaTrailing={
              conversationExecutionMode === 'cloud' && mediaMode !== 'video' ? (
                <ComposerApprovalModeControl />
              ) : null
            }
            onSend={handleComposerSend}
            isStreaming={isStreaming || councilChat.busy}
            onStop={councilChat.requestStop ?? handleStop}
            onOpenModelPicker={handleOpenModelPicker}
            onOpenVoiceMode={voiceModeAvailable ? handleOpenVoiceMode : undefined}
            onOpenCompare={compareAction}
            onOpenExport={handleOpenExport}
            onOpenAddToChat={handleOpenAddToChat}
            isOnline={conversationExecutionMode === 'local' || isOnline}
            queueSize={queueSize}
            attachRef={chatInputAttachRef}
            sendPreview={sendPreviewInput}
            attachmentPrivacyShortLabel={sendPreviewPresentation.privacyShortLabel}
            isThreadActive={conversationMessages.length > 0}
            exhaustedUsageRecovery={usageLimit.exhaustedRecovery}
            initialText={initialPrompt || undefined}
            draftKey={id}
            conversationId={id}
            draftProvenance={composerDraftProvenance}
            selectedSkillName={
              conversationExecutionMode === 'cloud' &&
              clerkUserId &&
              skillSelection?.ownerId === clerkUserId
                ? skillSelection.name
                : undefined
            }
            onClearSelectedSkill={clearSelectedSkill}
            onRefusedSendChange={setComposerHoldsRefusedSend}
            onHasTextChange={setComposerHasText}
          />
        )}

        <StyleSelector openSignal={styleSelectorOpenSignal} />

        {id ? <CouncilReportSheet conversationId={id} /> : null}

        <ProjectSelectorBar
          openSignal={projectPickerOpenSignal}
          {...(conversation && id
            ? {
                conversation: {
                  id,
                  ...(conversation.projectId ? { projectId: conversation.projectId } : {}),
                  executionMode: conversationExecutionMode,
                },
              }
            : {})}
        />

        {/* Model picker bottom sheet, conversationId scopes the reasoning-effort
            selector to this conversation (agentControlStore override). */}

        {/* First-run intro carrying the recording disclosure, then the voice
            picker, then the inline bar. The thread above stays visible for the
            inline mode, references-2 voice-03. */}
        <VoiceOnboardingSheet
          visible={voiceIntroVisible}
          mode={voiceOnboardingMode}
          onContinue={handleVoiceIntroContinue}
          onDismiss={handleVoiceIntroDismiss}
        />

        <VoicePickerSheet
          visible={voicePickerVisible}
          onStart={handleVoicePickerStart}
          onDismiss={handleVoicePickerDismiss}
        />

        <VoiceInlineBar
          visible={voiceInlineVisible}
          phase={inlineVoicePhase}
          audioLevel={inlineVoiceLevel}
          muted={inlineVoiceMuted}
          notice={voiceFallbackReason}
          attachments={voiceAttachments.attachments}
          attachmentPrivacyLabel={sendPreviewPresentation.privacyShortLabel}
          onRemoveAttachment={voiceAttachments.remove}
          onAttach={handleOpenAddToChat}
          onOpenKeyboard={handleExitInlineVoice}
          onToggleMic={inlineMicPress}
          onExit={handleExitInlineVoice}
        />

        {/* Full-duplex voice for a cloud conversation: the same live session the
            web app runs, sharing this conversation's thread. */}
        <LiveVoiceComposer
          executionMode={conversationExecutionMode}
          visible={liveVoiceVisible}
          conversationId={id ?? null}
          model={selectedModel}
          ensureConversation={handleEnsureVoiceConversation}
          onSwitchToText={handleSwitchLiveVoiceToText}
          onEnded={handleLiveVoiceEnded}
          onStartWorkTask={handleVoiceStartWorkTask}
        />

        <ConversationExportSheet
          visible={exportSheetVisible}
          onClose={() => setExportSheetVisible(false)}
          messages={conversationMessages}
          title={title}
        />

        <ContextDetailsSheet
          visible={contextSheetVisible}
          modelId={selectedModel}
          messages={conversationMessages}
          onClose={() => setContextSheetVisible(false)}
          onStartFreshChat={handleNewChat}
        />

        {/* Mounted only while this chat has a paywall error: an always-mounted
            sheet was seen opening by itself after an iPad resize and rotation. */}
        {paywallError ? (
          <PaywallBottomSheet
            openOnMount
            feature={paywallError.feature}
            requiredTier={paywallError.requiredTier}
            reason={paywallError.reason}
            recoveryAction={paywallError.recoveryAction}
            resetLabel={paywallResetLabel}
            onChooseStandardModel={
              paywallPresentation?.suggestStandardModel ? handlePaywallChooseModel : undefined
            }
            onDismiss={clearPaywallError}
          />
        ) : null}

        <ModeSwitchModal
          visible={modeSwitchState.visible}
          fromMode={modeSwitchState.fromMode}
          toMode={modeSwitchState.toMode}
          onConfirm={handleModeSwitchConfirm}
          onCancel={handleModeSwitchCancel}
        />

        <RenameConversationModal rename={conversationActions.rename} />
      </KeyboardAvoidingView>
      <AddToChatSheet
        destinationKey={id ?? 'unavailable'}
        ref={addToChatRef}
        onCamera={handleSheetCamera}
        onPhotos={handleSheetPhotos}
        onPasteImage={handleSheetPasteImage}
        onFile={handleSheetFile}
        onOpenCloudAccess={handleOpenCloudSignIn}
        onOpenStyleSelector={handleOpenStyleSelector}
        onOpenProjectPicker={handleSheetProjectPicker}
        onAttachFromLibrary={handleAttachFromLibrary}
        onOpenSkills={handleOpenSkills}
        offersOutputFormat
        conversationProjectId={conversation?.projectId ?? null}
      />
      <ModelPickerSheet
        sheetRef={modelPickerRef}
        openSignal={modelPickerOpenSignal}
        onVisibilityChange={setModelPickerVisible}
        modelScope={modelPickerScope}
        conversationId={id}
        onSelect={handleModelSelect}
        onOpenCloudAccess={handleOpenCloudSignIn}
        showEffort={false}
      />
    </SafeAreaView>
  );
}
