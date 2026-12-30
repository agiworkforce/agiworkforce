import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSegments, Slot } from 'expo-router';
import * as Linking from 'expo-linking';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { reloadAppAsync } from 'expo';
import {
  View,
  Alert,
  Appearance,
  BackHandler,
  Platform,
  ToastAndroid,
  AppState,
  LogBox,
  type AppStateStatus,
} from 'react-native';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { answerCloudSession } from '@/src/features/chat/store/cloudModeFallback';
import { installCloudModeDoor } from '@/src/features/chat/store/cloudModeDoor';
import { useLocalSettingsStore } from '@/stores/settings/localSettingsStore';
import { useCloudSettingsStore } from '@/stores/settings/cloudSettingsStore';
import { useAuthStore } from '@/src/features/auth/store';
import {
  isTermsAnswerPending,
  useTermsAcceptanceStore,
} from '@/src/features/auth/store/termsAcceptanceStore';
import {
  adultEligibilityNeedsAnswer,
  isAdultEligibilityAnswerPending,
  isAdultEligibilityConfirmed,
  useAdultEligibilityStore,
} from '@/src/features/auth/store/adultEligibilityStore';
import { useWaitlistStore } from '@/src/features/waitlist/store';
import { useTierStore } from '@/src/features/billing/store';
import { usePlanLoadUntilKnown } from '@/src/features/model-picker/planLoad';
import {
  clearLocalCloudAccountState,
  clearUnsentCloudWork,
} from '@/src/features/auth/services/cloudAccountTeardown';
import {
  dropUnsentWorkKeptForOthers,
  expireKeptUnsentWork,
  hasKeptUnsentWork,
  restoreKeptUnsentWork,
} from '@/src/features/auth/services/keptUnsentWork';
import {
  activateCloudAccount,
  invalidateCloudAccount,
  recordedCloudAccountOwnerId,
} from '@/src/features/auth/services/cloudAccountSession';
import {
  isSignInOwedForEndedSession,
  oweSignInForEndedSession,
  settleSignInForEndedSession,
} from '@/src/features/auth/services/endedSession';
import {
  readPendingSignOut,
  settlePendingSignOutOf,
} from '@/src/features/auth/services/pendingSignOut';
import { owePushDeviceRelease } from '@/src/features/auth/services/pushTokenAccountLifecycle';
import { usePushTokenAccountRegistration } from '@/src/features/auth/hooks/usePushTokenAccountRegistration';
import { storage, initMmkvEncryption } from '@/lib/mmkv';
import { clearBiometricFlag, hydrateBiometricFlag } from '@/lib/biometricFlagStore';
import {
  isLoggedOutClerkSession,
  loadClerkSessionRecord,
} from '@/src/features/auth/services/clerkSessionRecord';
import { forgetKeychainAfterReinstall } from '@/src/features/auth/services/reinstallReset';
import { useBiometricGate } from '@/src/features/auth/hooks/useBiometricGate';
import { AppLockOverlay } from '@/src/features/auth/components/AppLockOverlay';
import { stageRouteHandoff } from '@/src/navigation/routeHandoff';
import { AccountSecurityVerificationPrompt } from '@/src/features/auth/components/AccountSecurityVerificationPrompt';
import { AccountAccessNoticeHost } from '@/src/features/auth/components/AccountAccessNotice';
import { SecureStorageUnavailable } from '@/src/features/auth/components/SecureStorageUnavailable';
import { ThemeVars, useTheme } from '@/src/ui/theme';
import { ClerkProvider, useAuth } from '@clerk/expo';
import { tokenCache } from '@clerk/expo/token-cache';
import { resourceCache } from '@clerk/expo/resource-cache';
import {
  CLERK_LOAD_SETTLE_MS,
  CLERK_NATIVE_AUTH_OPTIONS,
  CLERK_PUBLISHABLE_KEY,
  holdTokensUntilClerkAnswers,
  setClerkTokenMinter,
} from '@/src/integrations/clerk';
import { FEATURES } from '@/lib/v1FeatureFlags';
import * as Crypto from 'expo-crypto';
import { setUuidV7RandomSource } from '@agiworkforce/utils/uuidv7';
import { startCloudSyncLoop, stopCloudSyncLoop, syncNow } from '@/services/cloudSyncEngine';
import { clearAuthSession } from '@/services/authSession';
import { isClerkLoaded } from '@/services/endClerkSession';
import {
  deviceAccountErrorMessage,
  getDeviceAccountsClerk,
} from '@/src/features/accounts/deviceAccounts';
import { isAgiWorkforceUniversalLinkHost } from '@/src/integrations/universalLinks';
import { restoreStoredLanguage } from '@/src/i18n';
import { subscribeToIOSShareInbox } from '@/src/features/share-preview/iosShareInbox';
import { onDeviceRecognizerGuaranteed } from '@/src/features/voice/services/voiceInput';
import { NEW_CHAT_VOICE_TARGET, stageVoiceStart } from '@/src/features/voice/voiceStartHandoff';
import {
  parseSharedFilesParam,
  stagedIntentFileUri,
  stageSharedFileAttachments,
} from '@/src/features/share-preview/sharedAttachments';
import {
  beginCloudPostAuthIntent,
  beginCloudPostAuthIntentForChat,
  clearPendingIntentLink,
  clearPostAuthIntent,
  consumePendingCloudChat,
  consumePendingIntentLink,
  consumePostAuthDestination,
  stagePendingIntentLink,
} from '@/src/features/auth/services/postAuthIntent';
import { completePendingPostAuthIntentForLoadedSession } from '@/src/features/auth/actions/postAuthIntent';

export { default as ErrorBoundary } from './error';

setUuidV7RandomSource((byteCount) => Crypto.getRandomBytes(byteCount));
import {
  setupNotificationListeners,
  handleInitialNotification,
  setNavigatorReady,
  setPushTypeReceivedListener,
  setSignedIn,
} from '@/services/notifications';
import { setLinkBrowserPreferenceReader } from '@/lib/safeOpenURL';
import { useNotificationPrefsStore } from '@/stores/notificationPrefsStore';
import { registerBackgroundFetch, unregisterBackgroundFetch } from '@/services/backgroundFetch';
import { isAgeGateConfirmed } from '@/src/features/auth/services/ageGate';
import {
  CLOUD_SIGN_IN_RETURN_PATH,
  resolveRootRedirect,
} from '@/src/features/auth/services/rootRouting';
import { isCloudAccountAdditionOpenFor } from '@/src/features/auth/services/accountAddition';
import { OfflineBanner } from '@/src/features/edge-cases/components/OfflineBanner';
import { ToastHost } from '@/src/shared/components/Toast';
import { ActionMenuHost } from '@/src/shared/components/ActionMenuHost';
import { AppleRevokeListener } from '@/src/features/auth/components/AppleRevokeListener';
import { CloudSyncErrorNotice } from '@/src/features/edge-cases/components/CloudSyncErrorNotice';
import { CapabilityProvider, refreshRemoteCapabilities } from '@/src/lib/Capabilities';
import { refreshRolloutRings, useRolloutStore } from '@/src/features/rollout';
import { registerAppTransactionForAccount } from '@/src/features/age-assurance/appTransaction';
import { holdLaunchSplash, useLaunchSplashRelease } from '@/src/shared/hooks/useLaunchSplash';
import { lockPhonePortrait } from '@/src/shared/hooks/useLandscapeWhileOpen';
import { TextScaleBoundary } from '@/src/shared/components/TextScaleBoundary';
import { useLocalModelMemoryRelease } from '@/src/features/model-picker/useLocalModelMemoryRelease';
import '../global.css';

installCloudModeDoor();
holdLaunchSplash();
lockPhonePortrait();
setLinkBrowserPreferenceReader(() => useLocalSettingsStore.getState().linkBrowser === 'system');
setPushTypeReceivedListener((type) =>
  useNotificationPrefsStore.getState().notePushTypeReceived(type),
);

LogBox.ignoreLogs([
  '[React Native ExecuTorch] No content-length header for ',
  'Clerk: Clerk has been loaded with development keys',
  'Ignoring DevTools app debug target',
]);

let backgroundFetchLifecycle: Promise<void> = Promise.resolve();
const STARTUP_RECOVERY_DELAY_MS = 10_000;
/** How often an open app asks about a picture or video that took longer than its turn waited. */
const OUTLASTED_MEDIA_CHECK_MS = 30_000;

function queueBackgroundFetchLifecycle(operation: () => Promise<void>): Promise<void> {
  const transition = backgroundFetchLifecycle.catch(() => undefined).then(operation);
  backgroundFetchLifecycle = transition;
  return transition;
}

type AppRouter = ReturnType<typeof useRouter>;

interface LinkArrival {
  id: number;
  url: string;
}

function isIntentLink(url: string): boolean {
  const parsed = Linking.parse(url);
  return (
    (parsed.scheme ?? '').toLowerCase() === 'agiworkforce' &&
    (parsed.hostname ?? '').toLowerCase() === 'intent'
  );
}

function chatLinkId(url: string): string | null {
  const parsed = Linking.parse(url);
  const scheme = (parsed.scheme ?? '').toLowerCase();
  const hostname = (parsed.hostname ?? '').toLowerCase();
  const segments = (parsed.path ?? '').split('/').filter(Boolean);
  if (scheme === 'agiworkforce' && hostname === 'chat' && segments.length === 1) {
    return segments[0] ?? null;
  }
  if (
    scheme === 'https' &&
    isAgiWorkforceUniversalLinkHost(hostname) &&
    segments[0] === 'chat' &&
    segments.length === 2
  ) {
    return segments[1] ?? null;
  }
  return null;
}

function isLocalChatOnThisDevice(chatId: string): boolean {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { useChatMessageStore } = require('@/stores/chat/chatMessageStore');
  const { executionModeForConversation } = require('@/src/features/chat/utils/conversationMode');
  /* eslint-enable @typescript-eslint/no-require-imports */
  return (
    useChatMessageStore.getState().conversations as {
      id: string;
      executionMode?: 'local' | 'cloud';
      model?: string;
      provider?: string;
    }[]
  ).some(
    (conversation) =>
      conversation.id === chatId && executionModeForConversation(conversation) === 'local',
  );
}

function openIntentLink(router: AppRouter, url: string): void {
  const parsed = Linking.parse(url);
  const segments = (parsed.path ?? '').split('/').filter(Boolean);
  const verb = segments[0];
  const queryParams = parsed.queryParams ?? {};
  const getParam = (key: string): string | undefined => {
    const value = queryParams[key];
    return typeof value === 'string' && value.length > 0 ? value : undefined;
  };

  switch (verb) {
    case 'chat':
      router.push('/(app)/(tabs)/chat' as Parameters<typeof router.push>[0]);
      break;
    case 'camera':
      router.push('/(app)/camera' as Parameters<typeof router.push>[0]);
      break;
    case 'voice':
      if (onDeviceRecognizerGuaranteed()) {
        router.push('/(app)/voice' as Parameters<typeof router.push>[0]);
      } else {
        stageVoiceStart(NEW_CHAT_VOICE_TARGET);
        router.push('/(app)/(tabs)/chat' as Parameters<typeof router.push>[0]);
      }
      break;
    case 'ask': {
      const prompt = getParam('prompt');
      if (prompt) {
        router.push(
          `/(app)/share-preview?text=${encodeURIComponent(prompt)}` as Parameters<
            typeof router.push
          >[0],
        );
      } else {
        router.push('/(app)/(tabs)/chat' as Parameters<typeof router.push>[0]);
      }
      break;
    }
    case 'summarize': {
      const text = getParam('text');
      if (text) {
        router.push(
          `/(app)/share-preview?text=${encodeURIComponent(
            `Summarize this:\n\n${text}`,
          )}` as Parameters<typeof router.push>[0],
        );
      }
      break;
    }
    case 'remind': {
      const reminder = getParam('reminder');
      const due = getParam('due');
      if (reminder) {
        if (Platform.OS === 'ios') {
          router.push(
            `/(app)/reminder-review?title=${encodeURIComponent(reminder)}${
              due ? `&due=${encodeURIComponent(due)}` : ''
            }` as Parameters<typeof router.push>[0],
          );
        } else {
          const dueDate = due ? new Date(due) : null;
          const dueLabel =
            dueDate && Number.isFinite(dueDate.getTime()) ? dueDate.toLocaleString() : null;
          const message = dueLabel
            ? `Remind me to ${reminder} at ${dueLabel}`
            : `Remind me to ${reminder}`;
          router.push(
            `/(app)/share-preview?text=${encodeURIComponent(message)}` as Parameters<
              typeof router.push
            >[0],
          );
        }
      }
      break;
    }
    case 'share': {
      const text = getParam('text');
      const nativeTruncated = getParam('truncated') === '1';
      const handoffKey = stageSharedFileAttachments(parseSharedFilesParam(getParam('files')));
      const omittedFiles = getParam('omitted');
      if ((text && text.trim()) || handoffKey || omittedFiles) {
        router.push(
          `/(app)/share-preview?text=${encodeURIComponent(text ?? '')}${
            nativeTruncated ? '&nativeTruncated=1' : ''
          }${handoffKey ? `&handoff=${encodeURIComponent(handoffKey)}` : ''}${
            omittedFiles ? `&omittedFiles=${encodeURIComponent(omittedFiles)}` : ''
          }` as Parameters<typeof router.push>[0],
        );
      }
      break;
    }
    case 'translate': {
      const text = getParam('text');
      const targetLanguage = getParam('targetLanguage');
      router.push({
        pathname: '/(app)/translate' as const,
        params: {
          ...(text ? { text } : {}),
          ...(targetLanguage ? { targetLanguage } : {}),
        },
      });
      break;
    }
    case 'scan': {
      const imageUri = stagedIntentFileUri(getParam('imageUri'));
      router.push({
        pathname: '/(app)/scan' as const,
        params: imageUri ? { imageUri } : {},
      });
      break;
    }
    case 'analyze_image': {
      const imageUri = stagedIntentFileUri(getParam('imageUri'));
      const question = getParam('question');
      router.push({
        pathname: '/(app)/camera' as const,
        params: {
          ...(imageUri ? { imageUri } : {}),
          ...(question ? { question } : {}),
        },
      });
      break;
    }
    case 'transcribe': {
      const audioUri = stagedIntentFileUri(getParam('audioUri'));
      router.push({
        pathname: '/(app)/voice' as const,
        params: audioUri ? { audioUri } : {},
      });
      break;
    }
    default:
      break;
  }
}

// Clerk never reports `isLoaded` when its environment call fails (an offline
// launch, a disabled instance). Everything keyed off it then reads "Checking…"
// for the life of the process and the rows it gates do nothing when tapped.
// Signed-out is the fail-closed answer for Cloud and it is the truthful one for
// a Local-only session, so settle on it after CLERK_LOAD_SETTLE_MS rather than
// waiting forever.
function ClerkTokenBridge() {
  const clerkAuth = useAuth(CLERK_NATIVE_AUTH_OPTIONS);
  const { getToken, userId, isLoaded, sessionId } = clerkAuth;
  const isSignedIn = clerkAuth.isSignedIn && !isLoggedOutClerkSession(sessionId);
  const setClerkSignedIn = useAuthStore((s) => s.setClerkSignedIn);
  const setClerkUserId = useAuthStore((s) => s.setClerkUserId);
  const setClerkLoaded = useAuthStore((s) => s.setClerkLoaded);
  const setCloudAccess = useWaitlistStore((s) => s.setCloudAccess);
  const termsUserId = useTermsAcceptanceStore((s) => s.userId);
  const termsStatus = useTermsAcceptanceStore((s) => s.status);
  const eligibilityUserId = useAdultEligibilityStore((s) => s.userId);
  const eligibilityStatus = useAdultEligibilityStore((s) => s.status);
  const wasSignedIn = useRef(false);

  useEffect(() => {
    if (isLoaded) return;
    holdTokensUntilClerkAnswers();
    const settle = setTimeout(() => {
      console.warn('[RootLayout] Clerk did not load, settling on signed out');
      setClerkTokenMinter(null, null);
      setClerkUserId(null);
      setClerkSignedIn(false);
      setCloudAccess(false);
      setClerkLoaded(true);
    }, CLERK_LOAD_SETTLE_MS);
    return () => clearTimeout(settle);
  }, [isLoaded, setClerkLoaded, setClerkSignedIn, setClerkUserId, setCloudAccess]);

  useEffect(() => {
    if (isLoaded) void useAuthStore.getState().endLoggedOutSessions();
  }, [isLoaded, sessionId]);

  useEffect(() => {
    if (!isLoaded) return;
    if (isSignedIn) {
      if (!userId) {
        return;
      }
      expireKeptUnsentWork();
      dropUnsentWorkKeptForOthers(userId);
      setClerkTokenMinter(getToken, () => userId ?? null);
      setClerkUserId(userId);
      if (readPendingSignOut()) useAuthStore.getState().settleInterruptedSignOut();
      if (termsUserId !== userId) {
        void useTermsAcceptanceStore.getState().verify(userId);
      }
      if (eligibilityUserId !== userId) {
        void useAdultEligibilityStore.getState().verify(userId);
      }
      const eligibility = { userId: eligibilityUserId, status: eligibilityStatus };
      if (
        termsUserId !== userId ||
        termsStatus !== 'accepted' ||
        !isAdultEligibilityConfirmed(eligibility, userId)
      ) {
        if (
          (termsUserId === userId && termsStatus === 'required') ||
          (eligibilityUserId === userId &&
            (eligibilityStatus === 'age_required' || eligibilityStatus === 'ineligible'))
        ) {
          answerCloudSession(null);
        }
        const recordedOwnerId = recordedCloudAccountOwnerId();
        if (recordedOwnerId !== userId) useRolloutStore.getState().clear();
        if (
          useAuthStore.getState().isClerkSignedIn ||
          (recordedOwnerId !== null && recordedOwnerId !== userId)
        ) {
          invalidateCloudAccount();
          clearLocalCloudAccountState(
            recordedOwnerId !== null && recordedOwnerId !== userId
              ? { unsentWorkOwnerId: recordedOwnerId }
              : { sessionEndedFor: userId },
          );
        }
        setCloudAccess(false);
        setClerkSignedIn(false);
        if (
          !isTermsAnswerPending({ userId: termsUserId, status: termsStatus }, userId) &&
          !isAdultEligibilityAnswerPending(eligibility, userId)
        ) {
          setClerkLoaded(true);
        }
        return;
      }
      const owner = activateCloudAccount(userId);
      if (owner.changed) {
        clearLocalCloudAccountState(
          owner.previousOwnerId === null
            ? { keepUnsentWork: true }
            : { unsentWorkOwnerId: owner.previousOwnerId },
        );
        restoreKeptUnsentWork(userId);
        useRolloutStore.getState().clear();
        startCloudSyncLoop();
      }
      setCloudAccess(true);
      completePendingPostAuthIntentForLoadedSession({
        isLoaded,
        isSignedIn,
        userId,
        termsAccepted: termsUserId === userId && termsStatus === 'accepted',
        cloudUnlocked: useWaitlistStore.getState().cloudUnlocked,
        subscriptionTier: useTierStore.getState().tier,
      });
      wasSignedIn.current = true;
      setClerkSignedIn(true);
      setClerkLoaded(true);
      answerCloudSession(userId);
      void refreshRolloutRings();
      void registerAppTransactionForAccount(userId);
    } else {
      // A log out retires the Cloud owner before the SDK forgets the session, so an owner still
      // recorded here means the session ended under them, unless a log out the person asked for
      // was cut short, by the app being closed for example.
      const endedOwnerId = recordedCloudAccountOwnerId();
      // Without a connection and without its stored copy the SDK shows nobody and knows nothing.
      const clerk = getDeviceAccountsClerk();
      const askedFor = (!clerk || isClerkLoaded(clerk)) && settlePendingSignOutOf(endedOwnerId);
      if (endedOwnerId !== null && !askedFor) oweSignInForEndedSession();
      useRolloutStore.getState().clear();
      clearPostAuthIntent();
      if (wasSignedIn.current) {
        wasSignedIn.current = false;
        clearPendingIntentLink();
      }
      setClerkTokenMinter(null, null);
      useTermsAcceptanceStore.getState().reset();
      useAdultEligibilityStore.getState().reset();
      setClerkUserId(null);
      setClerkSignedIn(false);
      invalidateCloudAccount();
      setCloudAccess(false);
      // Unsent work no record says who and how long for would stay on the phone for good.
      clearLocalCloudAccountState(
        askedFor
          ? { unsentWorkOwnerId: endedOwnerId }
          : endedOwnerId !== null || hasKeptUnsentWork()
            ? { keepUnsentWork: true, sessionEndedFor: endedOwnerId }
            : {},
      );
      answerCloudSession(null);
      setClerkLoaded(true);
    }
  }, [
    getToken,
    userId,
    sessionId,
    isLoaded,
    isSignedIn,
    setClerkLoaded,
    setClerkSignedIn,
    setClerkUserId,
    setCloudAccess,
    termsUserId,
    termsStatus,
    eligibilityUserId,
    eligibilityStatus,
  ]);

  // Loaded with signed-in false reads as signed out, and the chat tab answers
  // that by persisting Local Mode. A session whose Terms or age answer is still
  // in flight is neither, so it stays unloaded, bounded by the same settle
  // window; a Local fallback taken before any answer returns to Cloud only when
  // the recorded Cloud account confirms (answerCloudSession).
  const termsAnswerPending =
    isLoaded &&
    isSignedIn === true &&
    typeof userId === 'string' &&
    (isTermsAnswerPending({ userId: termsUserId, status: termsStatus }, userId) ||
      isAdultEligibilityAnswerPending(
        { userId: eligibilityUserId, status: eligibilityStatus },
        userId,
      ));

  useEffect(() => {
    if (!termsAnswerPending) return;
    const settle = setTimeout(() => setClerkLoaded(true), CLERK_LOAD_SETTLE_MS);
    return () => clearTimeout(settle);
  }, [termsAnswerPending, setClerkLoaded]);

  useEffect(() => {
    return () => {
      useAuthStore.getState().setClerkLoaded(false);
      clearPostAuthIntent();
      setClerkTokenMinter(null, null);
      useAuthStore.getState().setClerkUserId(null);
      useAuthStore.getState().setClerkSignedIn(false);
      useWaitlistStore.getState().setCloudAccess(false);
    };
  }, []);

  return null;
}

export default function RootLayout() {
  const [storageStatus, setStorageStatus] = useState<'pending' | 'ready' | 'unavailable'>(
    'pending',
  );
  const [startupTimedOut, setStartupTimedOut] = useState(false);
  const [startupRestarting, setStartupRestarting] = useState(false);
  const startupRestartRequested = useRef(false);
  const isMmkvReady = storageStatus === 'ready' && !startupRestarting;

  useLaunchSplashRelease(storageStatus !== 'pending');
  const isLoading = useAuthStore((s) => s.isLoading);
  const isInitialized = useAuthStore((s) => s.isInitialized);
  const initialize = useAuthStore((s) => s.initialize);
  const isClerkSignedIn = useAuthStore((s) => s.isClerkSignedIn);
  const clerkUserId = useAuthStore((state) => state.clerkUserId);
  const isClerkLoaded = useAuthStore((s) => s.isClerkLoaded);
  const termsStatus = useTermsAcceptanceStore((s) => s.status);
  const eligibilityUserId = useAdultEligibilityStore((s) => s.userId);
  const eligibilityStatus = useAdultEligibilityStore((s) => s.status);
  const accountAgeConfirmed = isAdultEligibilityConfirmed(
    { userId: eligibilityUserId, status: eligibilityStatus },
    clerkUserId,
  );
  const cloudAnswerOwed =
    Boolean(clerkUserId) &&
    (termsStatus === 'required' ||
      termsStatus === 'error' ||
      adultEligibilityNeedsAnswer(
        { userId: eligibilityUserId, status: eligibilityStatus },
        clerkUserId,
      ));
  const authEnabled = FEATURES.auth;
  const refreshTier = useTierStore((s) => s.refreshTier);
  const segments = useSegments();
  const router = useRouter();
  const [linkArrival, setLinkArrival] = useState<LinkArrival | null>(null);
  const linkArrivalCount = useRef(0);
  const initialLinkRead = useRef(false);
  const initialNotificationRead = useRef(false);
  const handledPairingArrival = useRef(0);
  const handledIntentArrival = useRef(0);
  const handledResetArrival = useRef(0);
  const handledChatArrival = useRef(0);
  const backPressCount = useRef(0);
  const { colors: themeColors, statusBarStyle } = useTheme();
  const isCloud = useChatAppModeStore((s) => s.appMode) === 'cloud';
  const cloudNotificationsEnabled = useCloudSettingsStore((s) => s.notificationsEnabled);
  const previousIsCloudRef = useRef(isCloud);
  const localThemeMode = useLocalSettingsStore((s) => s.themeMode);
  const cloudThemeMode = useCloudSettingsStore((s) => s.themeMode);
  const themeMode = isCloud ? cloudThemeMode : localThemeMode;

  useEffect(() => {
    Appearance.setColorScheme(
      themeMode === 'dark' ? 'dark' : themeMode === 'light' ? 'light' : 'auto',
    );
  }, [themeMode]);
  useLocalModelMemoryRelease();
  const { isUnlocked, isCovered, isReady: isBiometricReady, authenticate } = useBiometricGate();
  const startupWaiting =
    storageStatus !== 'unavailable' &&
    (storageStatus === 'pending' ||
      !isBiometricReady ||
      (isUnlocked && (!isInitialized || isLoading)));
  const showStartupRecovery = startupTimedOut && (startupWaiting || startupRestarting);

  useEffect(() => {
    if (!startupWaiting) return;
    const timer = setTimeout(() => setStartupTimedOut(true), STARTUP_RECOVERY_DELAY_MS);
    return () => clearTimeout(timer);
  }, [startupWaiting]);

  const restartStartup = useCallback((reason: string, onFailure?: () => void) => {
    if (startupRestartRequested.current) return;
    startupRestartRequested.current = true;
    setStartupRestarting(true);
    void reloadAppAsync(reason).catch((err: unknown) => {
      console.warn('[RootLayout] App restart failed:', err);
      startupRestartRequested.current = false;
      setStartupRestarting(false);
      onFailure?.();
    });
  }, []);

  const resetAppLockKeepingLocalData = useCallback(() => {
    Alert.alert(
      'Reset app lock and sign out?',
      'This turns off App Lock and signs you out; local chats stay on this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset and sign out',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              // Retired before the SDK shows it, so the sign-out reads as chosen and not as a
              // session that ended.
              const signedOut = await clearAuthSession(() => {
                const ownerId = recordedCloudAccountOwnerId();
                if (ownerId !== null) owePushDeviceRelease(ownerId);
                invalidateCloudAccount();
              });
              clearUnsentCloudWork();
              await clearBiometricFlag();
              if (signedOut.restartNeeded)
                restartStartup('Open the app signed out after App Lock reset');
            })().catch((err) => {
              console.warn('[RootLayout] App lock reset failed:', err);
              Alert.alert('App lock was not reset', deviceAccountErrorMessage(err, 'sign-out'));
            });
          },
        },
      ],
    );
  }, [restartStartup]);

  const appLockEraseRunning = useRef(false);
  const eraseLocalDataToResetAppLock = useCallback(() => {
    const erase = () => {
      if (appLockEraseRunning.current) return;
      appLockEraseRunning.current = true;
      let lockMayBeOff = false;
      const restartAfterErase = () =>
        restartStartup('Open the app fresh after App Lock reset erased local data');
      void (async () => {
        const [{ wipeAllLocalData }, { resetLocalInMemoryState }] = await Promise.all([
          import('@/services/dsarExport'),
          import('@/src/features/settings/data-controls/localDataSnapshot'),
        ]);
        // resetLocalInMemoryState clears the App Lock flag, so the lock opens
        // only after the persistent wipe has finished.
        await wipeAllLocalData({
          afterPersistentWipe: async () => {
            lockMayBeOff = true;
            await resetLocalInMemoryState();
          },
        });
      })().then(restartAfterErase, (err: unknown) => {
        console.warn('[RootLayout] App lock reset erase failed:', err);
        // Once the flag may be cleared, only a fresh start reads the lock
        // state that was actually stored.
        if (lockMayBeOff) {
          restartAfterErase();
          return;
        }
        appLockEraseRunning.current = false;
        Alert.alert('Local data was not erased', 'App Lock is still on. Try again.');
      });
    };
    Alert.alert(
      'Erase AGI data on this device?',
      'Local chats, memory, settings and downloaded models are deleted and you are signed out. Cloud chats stay in your account.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Erase and reset', style: 'destructive', onPress: erase },
      ],
    );
  }, [restartStartup]);

  // Unlock already accepts the device passcode, so whoever reaches this reset
  // while the device has a lock is someone who cannot pass it. Turning App Lock
  // off for them must not leave the Local data it protects readable.
  const resetAppLock = useCallback(() => {
    void (async () => {
      try {
        const LocalAuthentication = await import('expo-local-authentication');
        const level = await LocalAuthentication.getEnrolledLevelAsync();
        if (level === LocalAuthentication.SecurityLevel.NONE) {
          resetAppLockKeepingLocalData();
          return;
        }
      } catch (err) {
        console.warn('[RootLayout] Device lock level unreadable, reset erases:', err);
      }
      eraseLocalDataToResetAppLock();
    })();
  }, [eraseLocalDataToResetAppLock, resetAppLockKeepingLocalData]);

  const openSecureStorage = useCallback(() => {
    setStartupTimedOut(false);
    setStorageStatus('pending');
    initMmkvEncryption()
      .then(async () => {
        // Clear what the keychain kept from a previous install before anything
        // reads it: the App Lock flag below, the Clerk session, routing.
        await forgetKeychainAfterReinstall();
        await loadClerkSessionRecord();
        hydrateBiometricFlag().catch((err) => {
          console.warn('[RootLayout] biometric flag hydrate failed:', err);
        });
        const language = await restoreStoredLanguage();
        if (language.directionChanged && !startupRestartRequested.current) {
          restartStartup('Apply app language direction', () => {
            setStorageStatus('ready');
          });
          return;
        }
        setStorageStatus('ready');
      })
      .catch((err: unknown) => {
        // The reason is a native exception string. It belongs in the log, not
        // on a screen a user reads.
        console.warn('[RootLayout] MMKV encryption init failed:', err);
        setStorageStatus('unavailable');
      });
  }, [restartStartup]);

  useEffect(() => {
    openSecureStorage();
  }, [openSecureStorage]);

  useEffect(() => {
    // A restart loses the timer that removes a shared export, so nothing can still be retained.
    void import('@/services/dsarTemporaryFile')
      .then(({ purgeDsarTemporaryFiles }) => purgeDsarTemporaryFiles())
      .catch((err) => {
        console.warn('[RootLayout] Leftover data export cleanup failed:', err);
      });
  }, []);

  useEffect(() => {
    if (!isUnlocked) return;
    initialize();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isUnlocked]);

  useEffect(() => {
    setSignedIn(isClerkSignedIn);
  }, [isClerkSignedIn]);

  useEffect(() => {
    if (!isMmkvReady || !isClerkSignedIn || !clerkUserId) return;
    startCloudSyncLoop();
    return () => stopCloudSyncLoop();
  }, [isMmkvReady, isClerkSignedIn, clerkUserId]);

  useEffect(() => {
    if (!isClerkSignedIn || !clerkUserId || !isInitialized) return;
    refreshTier().catch((err) => {
      console.warn('[RootLayout] Tier refresh failed:', err);
    });
  }, [isClerkSignedIn, clerkUserId, isInitialized, refreshTier]);

  useEffect(() => {
    if (!isMmkvReady) return;
    expireKeptUnsentWork();
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') expireKeptUnsentWork();
    });
    return () => subscription.remove();
  }, [isMmkvReady]);

  useEffect(() => {
    if (!isClerkSignedIn || !clerkUserId) return;

    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        refreshTier().catch((err) => {
          console.warn('[RootLayout] Foreground tier refresh failed:', err);
        });
        void refreshRolloutRings();
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription.remove();
  }, [isClerkSignedIn, clerkUserId, refreshTier]);

  useEffect(() => {
    if (!isMmkvReady || !isClerkSignedIn || !clerkUserId) return;
    const resume = (look?: { checkOnce: boolean }) => {
      void import('@/src/features/chat/actions/resumeGeneratedMedia')
        .then(({ resumeGeneratedMedia }) => resumeGeneratedMedia(look))
        .catch((err) => {
          console.warn('[RootLayout] Resuming unfinished pictures and videos failed:', err);
        });
    };
    resume();
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') resume();
    });
    const outlasted = setInterval(() => {
      if (AppState.currentState === 'active') resume({ checkOnce: true });
    }, OUTLASTED_MEDIA_CHECK_MS);
    return () => {
      subscription.remove();
      clearInterval(outlasted);
    };
  }, [isMmkvReady, isClerkSignedIn, clerkUserId]);

  // The plan, the switches and the staged rollouts come from one answer, so what failed with the
  // plan is asked for again with it.
  usePlanLoadUntilKnown(Boolean(isClerkSignedIn && clerkUserId && isCloud), () => {
    void refreshRemoteCapabilities();
    void refreshRolloutRings();
  });

  useEffect(() => {
    const enteredCloud = isCloud && !previousIsCloudRef.current;
    previousIsCloudRef.current = isCloud;
    if (!isClerkSignedIn || !clerkUserId || !isCloud) return;
    refreshTier().catch((err) => {
      console.warn('[RootLayout] Cloud-mode-entry tier refresh failed:', err);
    });
    if (!enteredCloud) return;
    void refreshRolloutRings();
    void registerAppTransactionForAccount(clerkUserId);
    if (isMmkvReady) void syncNow();
  }, [isClerkSignedIn, clerkUserId, isCloud, isMmkvReady, refreshTier]);

  useEffect(() => {
    setNavigatorReady(true);
    return () => setNavigatorReady(false);
  }, []);

  // Every arrival is its own event: the same link opened twice must be handled
  // twice, so an arrival carries an id instead of being held as the latest URL.
  // expo-linking keeps the last received URL in native memory that outlives a
  // JS reload, so a taken arrival is released there or the reload opens it again.
  useEffect(() => {
    const receive = (incoming: string | null) => {
      if (!incoming) return;
      Linking.clearInitialURL();
      linkArrivalCount.current += 1;
      setLinkArrival({ id: linkArrivalCount.current, url: incoming });
    };
    if (!initialLinkRead.current) {
      initialLinkRead.current = true;
      receive(Linking.getLinkingURL());
    }
    const subscription = Linking.addEventListener('url', ({ url: incoming }) => receive(incoming));
    return () => subscription.remove();
  }, []);

  // A Local Mode notification is still this app's notification, so the taps and
  // the cold-start check are wired in every mode and without an account
  // (MOBILE-053). Neither path asks the OS for permission (MOBILE-021).
  useEffect(() => {
    if (!isInitialized || (authEnabled && !isClerkLoaded)) return;
    return setupNotificationListeners();
  }, [authEnabled, isClerkLoaded, isInitialized]);

  useEffect(() => {
    if (!isInitialized || (authEnabled && !isClerkLoaded) || initialNotificationRead.current)
      return;
    initialNotificationRead.current = true;
    void handleInitialNotification().catch((err) => {
      console.warn('[RootLayout] Initial notification handling failed:', err);
    });
  }, [authEnabled, isClerkLoaded, isInitialized]);

  usePushTokenAccountRegistration({ isClerkSignedIn, clerkUserId, isCloud, isInitialized });

  // Polling for cloud approvals has nothing to poll outside Cloud Mode, and
  // nothing to report when the user has turned background alerts off
  // (MOBILE-076).
  useEffect(() => {
    if (!FEATURES.dispatch || !isClerkSignedIn || !clerkUserId || !isCloud) return;
    if (!cloudNotificationsEnabled) return;

    let disposed = false;
    const ownerId = clerkUserId;
    void queueBackgroundFetchLifecycle(async () => {
      await unregisterBackgroundFetch();
      if (
        disposed ||
        useAuthStore.getState().clerkUserId !== ownerId ||
        !useAuthStore.getState().isClerkSignedIn
      ) {
        return;
      }
      await registerBackgroundFetch();
    }).catch((err) => {
      if (!disposed) {
        console.warn('[RootLayout] Background fetch registration failed:', err);
      }
    });

    return () => {
      disposed = true;
      void queueBackgroundFetchLifecycle(() => unregisterBackgroundFetch()).catch((err) => {
        console.warn('[RootLayout] Background fetch unregister failed:', err);
      });
    };
  }, [isClerkSignedIn, clerkUserId, isCloud, cloudNotificationsEnabled]);

  useEffect(() => {
    if (!isInitialized || !isMmkvReady) return;
    const ageGateConfirmed = isAgeGateConfirmed(authEnabled && accountAgeConfirmed);
    if (cloudAnswerOwed && isCloud && ageGateConfirmed && segments[0] !== '(auth)') {
      router.replace(beginCloudPostAuthIntent());
      return;
    }
    const redirect = resolveRootRedirect({
      segments,
      authEnabled,
      isClerkLoaded,
      isClerkSignedIn,
      onboardingDone: Boolean(storage.getString('onboarding-done')),
      ageGateConfirmed,
      signInOwedForEndedSession: isSignInOwedForEndedSession(),
      addingAccount: isCloudAccountAdditionOpenFor(clerkUserId),
    });
    if (redirect?.pathname === CLOUD_SIGN_IN_RETURN_PATH) settleSignInForEndedSession();
    if (redirect) {
      const signedInArrival = redirect.pathname === '/(app)' && isClerkSignedIn;
      const destination = signedInArrival ? consumePostAuthDestination() : null;
      const chatId = signedInArrival ? consumePendingCloudChat() : null;
      router.replace(
        (chatId && destination === '/(app)'
          ? { pathname: '/(app)/chat/[id]', params: { id: chatId } }
          : destination
            ? { pathname: destination }
            : redirect) as never,
      );
    }
    // clerkUserId, not only isClerkSignedIn: a direct account switch keeps
    // signed-in true while onboarding and age-gate state, which this reads from
    // per-account storage, belong to a different person.
  }, [
    isClerkSignedIn,
    clerkUserId,
    isClerkLoaded,
    isInitialized,
    isMmkvReady,
    segments,
    router,
    authEnabled,
    accountAgeConfirmed,
    cloudAnswerOwed,
    eligibilityStatus,
    isCloud,
  ]);

  // Any Android app can register a custom scheme, so a pairing link counts only
  // from the `agiworkforce` scheme with host exactly `pair`, or from https on a
  // verified AGI domain with the pair route as the leading segment.
  useEffect(() => {
    if (!linkArrival || !isClerkSignedIn || !isInitialized) return;
    if (handledPairingArrival.current === linkArrival.id) return;
    handledPairingArrival.current = linkArrival.id;

    const parsed = Linking.parse(linkArrival.url);
    const scheme = (parsed.scheme ?? '').toLowerCase();
    const hostname = (parsed.hostname ?? '').toLowerCase();
    const path = parsed.path ?? '';
    const segments = path.split('/').filter(Boolean);

    const isCustomSchemePair = scheme === 'agiworkforce' && hostname === 'pair';
    const isUniversalLinkPair =
      scheme === 'https' &&
      isAgiWorkforceUniversalLinkHost(hostname) &&
      segments[0] === 'pair' &&
      segments.length <= 2;

    if (!isCustomSchemePair && !isUniversalLinkPair) return;
    if (!FEATURES.companion || !FEATURES.dispatch) return;

    const code =
      (parsed.queryParams?.code as string | undefined) ??
      (isCustomSchemePair ? segments[0] : segments[1]);

    if (code) {
      const PAIRING_CODE_RE = /^[A-Za-z0-9]{12}$|^[A-Za-z0-9]{8}$/;
      if (!PAIRING_CODE_RE.test(code)) {
        return;
      }
      stageRouteHandoff('companion-pairing-code', code);
      router.push({ pathname: '/(app)/companion' as const });
    }
  }, [linkArrival, isClerkSignedIn, isInitialized, router]);

  const appRouteBlocked =
    isMmkvReady &&
    ((cloudAnswerOwed && isCloud && isAgeGateConfirmed(authEnabled && accountAgeConfirmed)) ||
      resolveRootRedirect({
        segments: ['(app)'],
        authEnabled,
        isClerkLoaded,
        isClerkSignedIn,
        onboardingDone: Boolean(storage.getString('onboarding-done')),
        ageGateConfirmed: isAgeGateConfirmed(authEnabled && accountAgeConfirmed),
        signInOwedForEndedSession: isSignInOwedForEndedSession(),
        addingAccount: isCloudAccountAdditionOpenFor(clerkUserId),
      }) !== null);

  // The extension's inbox keeps a share until it is acknowledged, so it is claimed
  // only once the person is in the app: a preview pushed during onboarding, sign-in
  // or the Terms answer would be replaced by the redirect while its receipt stays held.
  const shareInboxOpen =
    isInitialized &&
    isMmkvReady &&
    !(authEnabled && !isClerkLoaded) &&
    !appRouteBlocked &&
    segments[0] === '(app)';

  useEffect(() => {
    if (!shareInboxOpen) return;
    return subscribeToIOSShareInbox(
      ({ receiptId, text, truncated, files, unavailableFileCount }) => {
        const handoffKey = stageSharedFileAttachments(files);
        router.push(
          `/(app)/share-preview?text=${encodeURIComponent(text)}${
            truncated ? '&nativeTruncated=1' : ''
          }${handoffKey ? `&handoff=${encodeURIComponent(handoffKey)}` : ''}${
            receiptId ? `&receipt=${encodeURIComponent(receiptId)}` : ''
          }${unavailableFileCount > 0 ? `&omittedFiles=${unavailableFileCount}` : ''}` as Parameters<
            typeof router.push
          >[0],
        );
      },
      (error) => {
        console.warn('[RootLayout] Could not import iOS shared content:', error);
      },
    );
  }, [shareInboxOpen, router]);

  // A link that arrives before first-run onboarding, sign-in or the Terms answer
  // is held and opened once the person reaches the app, instead of being
  // bounced away by the redirect above.
  useEffect(() => {
    if (!linkArrival || !isInitialized || !isMmkvReady) return;
    if (handledIntentArrival.current === linkArrival.id) return;
    if (!isIntentLink(linkArrival.url)) {
      handledIntentArrival.current = linkArrival.id;
      return;
    }
    if (authEnabled && !isClerkLoaded) return;
    handledIntentArrival.current = linkArrival.id;
    if (appRouteBlocked) {
      stagePendingIntentLink(linkArrival.url);
      return;
    }
    clearPendingIntentLink();
    openIntentLink(router, linkArrival.url);
  }, [
    linkArrival,
    isInitialized,
    isMmkvReady,
    isClerkLoaded,
    authEnabled,
    appRouteBlocked,
    router,
  ]);

  useEffect(() => {
    if (!isInitialized || !isMmkvReady || segments[0] !== '(app)') return;
    if (appRouteBlocked) return;
    const pendingLink = consumePendingIntentLink();
    if (pendingLink) openIntentLink(router, pendingLink);
  }, [isInitialized, isMmkvReady, segments, appRouteBlocked, router]);

  useEffect(() => {
    if (!authEnabled || !linkArrival || !isInitialized || !isMmkvReady) return;
    if (handledChatArrival.current === linkArrival.id) return;
    const chatId = chatLinkId(linkArrival.url);
    if (!chatId) {
      handledChatArrival.current = linkArrival.id;
      return;
    }
    const routeSegments: readonly string[] = segments;
    if (!isClerkLoaded || routeSegments[0] !== '(app)' || routeSegments[1] !== 'chat') return;
    handledChatArrival.current = linkArrival.id;
    if (isClerkSignedIn || isLocalChatOnThisDevice(chatId)) return;
    router.replace(beginCloudPostAuthIntentForChat(chatId));
  }, [
    linkArrival,
    authEnabled,
    isInitialized,
    isMmkvReady,
    isClerkLoaded,
    isClerkSignedIn,
    segments,
    router,
  ]);

  useEffect(() => {
    if (!FEATURES.auth || !linkArrival || !isInitialized) return;
    if (handledResetArrival.current === linkArrival.id) return;
    handledResetArrival.current = linkArrival.id;

    const parsed = Linking.parse(linkArrival.url);
    const scheme = (parsed.scheme ?? '').toLowerCase();
    const hostname = (parsed.hostname ?? '').toLowerCase();
    const segments = (parsed.path ?? '').split('/').filter(Boolean);

    const isResetPassword =
      scheme === 'https' &&
      isAgiWorkforceUniversalLinkHost(hostname) &&
      segments[0] === 'auth' &&
      segments[1] === 'reset-password' &&
      segments.length === 2;
    if (!isResetPassword) return;
    router.replace({ pathname: '/(auth)/reset-password' as const });
  }, [linkArrival, isInitialized, router]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (router.canGoBack()) {
        router.back();
        return true;
      }
      if (backPressCount.current === 0) {
        backPressCount.current = 1;
        ToastAndroid.show('Press back again to exit', ToastAndroid.SHORT);
        setTimeout(() => {
          backPressCount.current = 0;
        }, 2000);
        return true;
      }
      return false;
    });

    return () => subscription.remove();
  }, [router]);

  if (showStartupRecovery || storageStatus === 'unavailable') {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <StatusBar style={statusBarStyle} />
          <SecureStorageUnavailable
            startupTimedOut={showStartupRecovery}
            restarting={startupRestarting}
            onRetry={
              showStartupRecovery ? () => restartStartup('Retry app startup') : openSecureStorage
            }
          />
        </SafeAreaProvider>
      </GestureHandlerRootView>
    );
  }

  if (!isMmkvReady || !isInitialized || isLoading || !isBiometricReady) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: themeColors.background,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {isBiometricReady && !isUnlocked ? (
          <AppLockOverlay onUnlock={authenticate} onReset={resetAppLock} />
        ) : (
          <LoadingIndicator size="large" />
        )}
      </View>
    );
  }

  return (
    // The resource cache lets Clerk load from its last environment and client
    // while offline and retry the server when the network returns; without it
    // an offline or slow cold start settled signed out and fell back to Local.
    <ClerkProvider
      publishableKey={CLERK_PUBLISHABLE_KEY}
      tokenCache={tokenCache}
      __experimental_resourceCache={resourceCache}
    >
      <ClerkTokenBridge />
      <CapabilityProvider platform="mobile">
        <GestureHandlerRootView style={{ flex: 1 }}>
          <SafeAreaProvider>
            <StatusBar style={statusBarStyle} />
            {/* Publishes the resolved palette to NativeWind, so class-styled
                screens follow the theme instead of the dark constants Tailwind
                compiled in. Must wrap Slot, not sit beside it. */}
            <ThemeVars>
              <TextScaleBoundary>
                <View style={{ flex: 1 }}>
                  <OfflineBanner />
                  <SafeAreaProvider>
                    <Slot />
                  </SafeAreaProvider>
                </View>
              </TextScaleBoundary>
            </ThemeVars>
            <CloudSyncErrorNotice />
            <ToastHost />
            <ActionMenuHost />
            <AppleRevokeListener />
            <AccountSecurityVerificationPrompt />
            <AccountAccessNoticeHost />
            {/* The lock covers the app, it does not replace it: unmounting the
                navigator on every resume discarded the open conversation. */}
            {isUnlocked && !isCovered ? null : (
              <AppLockOverlay
                onUnlock={authenticate}
                onReset={resetAppLock}
                variant={isUnlocked ? 'cover' : 'locked'}
              />
            )}
          </SafeAreaProvider>
        </GestureHandlerRootView>
      </CapabilityProvider>
    </ClerkProvider>
  );
}
