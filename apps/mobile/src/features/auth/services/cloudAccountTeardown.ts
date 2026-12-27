import { storage, whenMmkvReady } from '@/lib/mmkv';
import { SET_ASIDE_MARKER } from '@/storage/unreadableFiles';
import { clearRouteHandoffs } from '@/src/navigation/routeHandoff';

const CLOUD_ACCOUNT_STORE_NAMES = [
  'chat-message-store-cloud',
  'memory-store-cloud',
  'projects-store-cloud',
  'library-store-cloud',
  'settings-store-cloud',
  'schedule-store',
  'tier-store',
] as const;

/**
 * Unsent words go with the account unless told otherwise: `keepUnsentWork`
 * leaves them alone, `sessionEndedFor` keeps them for that account to come back
 * to, and `unsentWorkOwnerId` limits the erasing to that account's words.
 */
export interface ClearCloudAccountOptions {
  keepUnsentWork?: boolean;
  sessionEndedFor?: string | null;
  unsentWorkOwnerId?: string | null;
}

function runTeardownStep(label: string, step: () => void): void {
  try {
    step();
  } catch (error) {
    console.warn(`[auth] Failed to clear Cloud ${label} state:`, error);
  }
}

function deleteSetAsideCloudStoreCopies(): void {
  const prefixes = CLOUD_ACCOUNT_STORE_NAMES.map((name) => `${name}${SET_ASIDE_MARKER}`);
  for (const key of storage.getAllKeys?.() ?? []) {
    if (prefixes.some((prefix) => key.startsWith(prefix))) storage.delete(key);
  }
}

function clearUnsentCloudWorkNow(ownerId?: string | null): void {
  /* eslint-disable @typescript-eslint/no-require-imports */
  runTeardownStep('offline Cloud sends', () => {
    const { clearAccountScopedOfflineQueue } = require('@/services/offlineQueue');
    clearAccountScopedOfflineQueue(ownerId ?? undefined);
  });

  runTeardownStep('Cloud composer drafts', () => {
    const { clearAccountScopedDrafts } = require('@/src/features/chat/draftStore');
    clearAccountScopedDrafts(ownerId ?? undefined);
  });

  runTeardownStep('unsynced artifact edits', () => {
    const { clearUnsentArtifactWork } = require('@/src/features/artifacts/store');
    clearUnsentArtifactWork(ownerId ?? undefined);
  });

  runTeardownStep('unsent feedback', () => {
    const { clearUnsentFeedback } = require('@/src/features/feedback/draft');
    clearUnsentFeedback(ownerId ?? undefined);
  });

  runTeardownStep('unsent work kept for the account', () => {
    const { forgetKeptUnsentWork } = require('@/src/features/auth/services/keptUnsentWork');
    forgetKeptUnsentWork(ownerId);
  });
  /* eslint-enable @typescript-eslint/no-require-imports */
}

function clearLocalCloudAccountStateNow({
  keepUnsentWork,
  sessionEndedFor,
  unsentWorkOwnerId,
}: ClearCloudAccountOptions): void {
  /* eslint-disable @typescript-eslint/no-require-imports */
  let cloudConversationIds: string[] = [];
  let cloudProjectIds: string[] = [];

  if (sessionEndedFor) {
    // Reads the chat cache and the sync marks, so it runs before both are cleared.
    runTeardownStep('unsent work kept for the account', () => {
      const { keepUnsentCloudWork } = require('@/src/features/chat/keepUnsentCloudWork');
      keepUnsentCloudWork(sessionEndedFor);
    });
  }

  runTeardownStep('app mode', () => {
    const { useChatAppModeStore } = require('@/src/features/chat/store/appModeStore');
    useChatAppModeStore.setState({ appMode: 'local' });
  });

  runTeardownStep('sync loop', () => {
    const { stopCloudSyncLoop } = require('@/services/cloudSyncEngine');
    stopCloudSyncLoop();
  });

  runTeardownStep('chat sync cursor', () => {
    const { useCloudSyncStateStore } = require('@/stores/chat/cloudSyncStateStore');
    useCloudSyncStateStore.getState().reset();
  });

  runTeardownStep('active Cloud chat execution', () => {
    const { clearCloudExecutionState } = require('@/stores/chat/chatExecutionStore');
    clearCloudExecutionState();
  });

  runTeardownStep('councils', () => {
    const { clearCouncilRuns } = require('@/src/features/council/runStore');
    const { clearCouncilComposers } = require('@/src/features/council/composerStore');
    clearCouncilRuns();
    clearCouncilComposers();
  });

  runTeardownStep('active Cloud image generation', () => {
    const {
      clearCloudImageGenerationState,
    } = require('@/src/features/chat/actions/runImageGenerationTurn');
    clearCloudImageGenerationState();
  });

  runTeardownStep('active Cloud video generation', () => {
    const {
      clearCloudVideoGenerationState,
    } = require('@/src/features/chat/actions/runVideoGenerationTurn');
    clearCloudVideoGenerationState();
  });

  runTeardownStep('Cloud conversation selection', () => {
    const { useChatCloudMessageStore } = require('@/stores/chat/chatCloudMessageStore');
    const { useChatMessageStore } = require('@/stores/chat/chatMessageStore');
    cloudConversationIds = useChatCloudMessageStore
      .getState()
      .conversations.map((conversation: { id: string }) => conversation.id);
    useChatMessageStore.getState().clearCloudConversationSelection(cloudConversationIds);
  });

  runTeardownStep('Cloud conversation pagination', () => {
    const { clearCloudConversationPagination } = require('@/stores/chat/chatMessageStore');
    clearCloudConversationPagination();
  });

  runTeardownStep('chat cache', () => {
    const { useChatCloudMessageStore } = require('@/stores/chat/chatCloudMessageStore');
    useChatCloudMessageStore.getState().clearCloudData();
  });

  runTeardownStep('desktop pairing', () => {
    const { useConnectionStore } = require('@/stores/connectionStore');
    useConnectionStore.getState().disconnect();
  });

  runTeardownStep('artifact cache', () => {
    const { clearAccountScopedArtifactState } = require('@/src/features/artifacts/store');
    clearAccountScopedArtifactState();
  });

  runTeardownStep('recent searches', () => {
    const { clearCloudRecentSearches } = require('@/src/features/search/recentSearches');
    clearCloudRecentSearches();
  });

  runTeardownStep('unreadable store copies', deleteSetAsideCloudStoreCopies);

  runTeardownStep('answers finished after the app closed', () => {
    const { clearInFlightTurnRuns } = require('@/src/features/chat/inFlightTurnRun');
    clearInFlightTurnRuns();
  });

  if (!keepUnsentWork && !sessionEndedFor) clearUnsentCloudWorkNow(unsentWorkOwnerId);

  runTeardownStep('composer handoff', () => {
    const { clearComposerHandoff } = require('@/src/features/chat/composerHandoff');
    clearComposerHandoff();
  });

  runTeardownStep('picker copies', () => {
    const { listDraftAttachmentUris } = require('@/src/features/chat/draftStore');
    const { listFeedbackPictureUris } = require('@/services/feedbackQueue');
    const { clearPickerCopies } = require('@/src/features/media/pickerCache');
    // Runs after the draft, feedback and hand-off steps, so only the files of what stays are kept.
    const kept = [...listDraftAttachmentUris(), ...listFeedbackPictureUris()];
    void clearPickerCopies(kept).catch((error: unknown) => {
      console.warn('[auth] Failed to clear Cloud picker copies state:', error);
    });
  });

  runTeardownStep('memory cache', () => {
    const { useCloudMemoryStore } = require('@/stores/memory/cloudMemoryStore');
    useCloudMemoryStore.getState().clearCloudMemoryData();
  });

  runTeardownStep('memory sync cursor', () => {
    const { useMemorySyncStateStore } = require('@/stores/memory/memorySyncStateStore');
    useMemorySyncStateStore.getState().resetMemorySync();
  });

  runTeardownStep('project cache', () => {
    const { useCloudProjectStore } = require('@/stores/projects/cloudProjectStore');
    cloudProjectIds = useCloudProjectStore
      .getState()
      .projects.map((project: { id: string }) => project.id);
    useCloudProjectStore.getState().clearCloudProjectData();
  });

  runTeardownStep('project sync cursor', () => {
    const { useProjectSyncStateStore } = require('@/stores/projects/projectSyncStateStore');
    useProjectSyncStateStore.getState().resetProjectSync();
  });

  runTeardownStep('settings sync cursor', () => {
    const { useSettingsSyncStateStore } = require('@/stores/settings/settingsSyncStateStore');
    useSettingsSyncStateStore.getState().resetSettingsSync();
  });

  runTeardownStep('settings cache', () => {
    const { useCloudSettingsStore } = require('@/stores/settings/cloudSettingsStore');
    useCloudSettingsStore.setState(useCloudSettingsStore.getInitialState());
  });

  runTeardownStep('Cloud agent controls', () => {
    const { useAgentControlStore } = require('@/stores/agentControlStore');
    useAgentControlStore.getState().clearCloudOverrides(cloudConversationIds, cloudProjectIds);
  });

  runTeardownStep('subscription entitlements', () => {
    const { useTierStore } = require('@/src/features/billing/store');
    useTierStore.getState().clearAccountEntitlements();
  });

  runTeardownStep('Cloud usage', () => {
    const { useCloudUsageStore } = require('@/src/features/settings/cloud-usage/store');
    useCloudUsageStore.getState().clear();
  });

  runTeardownStep('Cloud profile name', () => {
    const {
      useCloudProfileStore,
    } = require('@/src/features/settings/cloud-account/cloudProfileStore');
    useCloudProfileStore.getState().reset();
  });

  runTeardownStep('capability switches', () => {
    const { useRemoteCapabilityStore } = require('@/src/lib/Capabilities');
    useRemoteCapabilityStore.getState().clear();
  });

  runTeardownStep('promotional model catalogue', () => {
    const {
      useFreeQuotaCatalogueStore,
    } = require('@/src/features/model-picker/freeQuotaCatalogue');
    useFreeQuotaCatalogueStore.getState().clear();
  });

  runTeardownStep('promotional model selection', () => {
    const { useModelStore } = require('@/src/features/model-picker/store');
    const { getProviderOffering } = require('@agiworkforce/types');
    const {
      DEFAULT_LOCAL_MODEL_ID,
      isCloudManagedModelId,
    } = require('@/src/features/model-picker/service');
    const selected = useModelStore.getState().selectedModel;
    if (getProviderOffering(selected)) {
      useModelStore
        .getState()
        .setModel(useModelStore.getState().newChatModels.local ?? DEFAULT_LOCAL_MODEL_ID);
    } else if (isCloudManagedModelId(selected)) useModelStore.getState().restoreNewChatModel();
  });

  runTeardownStep('schedule cache', () => {
    const { useScheduleStore } = require('@/src/features/schedules/store');
    useScheduleStore.getState().clearAccountSchedules();
  });

  runTeardownStep('connector policy', () => {
    const { invalidateConnectorPolicy } = require('@/services/connectors');
    invalidateConnectorPolicy();
  });

  runTeardownStep('API authentication work', () => {
    const { resetApiAccountState } = require('@/services/api');
    resetApiAccountState();
  });

  runTeardownStep('Cloud upload progress', () => {
    const { useUploadLifecycleStore } = require('@/src/features/chat/upload/uploadLifecycle');
    useUploadLifecycleStore.getState().reset();
  });

  runTeardownStep('notification center', () => {
    const { notificationCenterStore } = require('@/services/notifications');
    notificationCenterStore.clear();
  });

  runTeardownStep('delivered notifications and badge', () => {
    const { clearDeliveredNotifications } = require('@/services/notifications');
    void clearDeliveredNotifications();
  });

  runTeardownStep('account notification feed', () => {
    const { useAccountNotificationFeed } = require('@/src/features/notifications/accountFeed');
    useAccountNotificationFeed.getState().reset();
  });

  runTeardownStep('background approval notifications', () => {
    const { resetBackgroundFetchAccountState } = require('@/services/backgroundFetch');
    resetBackgroundFetchAccountState();
  });

  runTeardownStep('server search cache', () => {
    const { useChatViewStore } = require('@/stores/chat/chatViewStore');
    useChatViewStore.getState().clearCloudSearchState();
  });

  runTeardownStep('Cloud conversation style and connectors', () => {
    const { useChatViewStore } = require('@/stores/chat/chatViewStore');
    useChatViewStore.getState().clearCloudConversationState(cloudConversationIds);
  });

  runTeardownStep('library cache', () => {
    const { useLibraryCacheStore } = require('@/src/features/library/libraryCacheStore');
    useLibraryCacheStore.getState().clearLibraryCache();
  });

  runTeardownStep('private image cache', () => {
    const { Image } = require('expo-image');
    // Images shown to the signed-out account must not stay on disk for the next one.
    void Promise.all([Image.clearMemoryCache(), Image.clearDiskCache()]).catch((error: unknown) => {
      console.warn('[auth] Failed to clear Cloud private image cache state:', error);
    });
  });

  runTeardownStep('Managed Cloud access', () => {
    const { useWaitlistStore } = require('@/src/features/waitlist/store');
    useWaitlistStore.getState().clear();
  });

  runTeardownStep('retained data exports', () => {
    const { purgeDsarTemporaryFiles } = require('@/services/dsarTemporaryFile');
    // The teardown is synchronous, so the removal runs on its own and reports its own failure.
    void purgeDsarTemporaryFiles().catch((error: unknown) => {
      console.warn('[auth] Failed to clear Cloud retained data exports state:', error);
    });
  });
  /* eslint-enable @typescript-eslint/no-require-imports */
}

function runNowAndOnceStorageIsReady(teardown: () => void): void {
  teardown();

  let registrationComplete = false;
  whenMmkvReady(() => {
    if (registrationComplete) teardown();
  });
  registrationComplete = true;
}

export function clearLocalCloudAccountState(options: ClearCloudAccountOptions = {}): void {
  // Held in memory only, so one clear is enough; the run repeated once storage
  // is ready would drop a link the next account staged in between.
  runTeardownStep('route handoffs', clearRouteHandoffs);
  runNowAndOnceStorageIsReady(() => clearLocalCloudAccountStateNow(options));
}

export function clearUnsentCloudWork(ownerId?: string | null): void {
  runNowAndOnceStorageIsReady(() => clearUnsentCloudWorkNow(ownerId));
}

export function hasQueuedCloudSends(): boolean {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { offlineQueue } = require('@/services/offlineQueue');
  /* eslint-enable @typescript-eslint/no-require-imports */
  return (offlineQueue.getQueue() as { provenance: { scope: string } }[]).some(
    (entry) => entry.provenance.scope === 'cloud',
  );
}
