import { create } from 'zustand';
import { getAuthToken } from '@/services/authSession';
import {
  clearLocalCloudAccountState,
  clearUnsentCloudWork,
  type ClearCloudAccountOptions,
} from '@/src/features/auth/services/cloudAccountTeardown';
import {
  activateCloudAccount,
  captureCloudAccountEpoch,
  invalidateCloudAccount,
  recordedCloudAccountOwnerId,
} from '@/src/features/auth/services/cloudAccountSession';
import {
  clearSignOutPending,
  forgetClerkCredential,
  markSignOutPending,
} from '@/src/features/auth/services/clerkCredential';
import {
  markClerkSessionsLoggedOut,
  markEveryClerkSessionLoggedOut,
} from '@/src/features/auth/services/clerkSessionRecord';
import {
  CLOUD_CHAT_POST_AUTH_INTENT,
  clearPostAuthIntent,
  stagePostAuthIntent,
} from '@/src/features/auth/services/postAuthIntent';
import {
  markPushSessionEnding,
  releasePushDeviceForAccountChange,
  releasePushDeviceForSignOut,
  requestPushReregistration,
  type PushSessionEnding,
} from '@/src/features/auth/services/pushTokenAccountLifecycle';
import {
  captureAskIntentForSignOut,
  restoreAskIntentAfterCapture,
  revokeAskIntentForSignOut,
  type AskIntentSignOutTarget,
} from '@/src/features/siri/askIntentToken';
import {
  DeviceAccountError,
  activateDeviceSession,
  activeDeviceSessionId,
  deviceAccountErrorMessage,
  endDeviceSession,
  getDeviceAccountsClerk,
  planSignOutHandover,
  readDeviceAccounts,
  type DeviceAccountsClerk,
} from '@/src/features/accounts/deviceAccounts';

interface SignOutOptions {
  /** For a log out the person did not ask for: their unsent words wait for them. */
  keepUnsentWork?: boolean;
}

export interface SignOutResult {
  /** False when the phone is logged out but the server may still list its session. */
  serverConfirmed: boolean;
}

interface AuthState {
  isLoading: boolean;
  isInitialized: boolean;
  isClerkSignedIn: boolean;
  setClerkSignedIn: (value: boolean) => void;
  clerkUserId: string | null;
  setClerkUserId: (value: string | null) => void;
  isClerkLoaded: boolean;
  setClerkLoaded: (value: boolean) => void;

  initialize: () => Promise<void>;
  signOut: (options?: SignOutOptions) => Promise<SignOutResult>;
  signOutAllAccounts: () => Promise<SignOutResult>;
  switchAccount: (sessionId: string) => Promise<void>;
}

type SignOutScope = {
  clerk: DeviceAccountsClerk | null;
  activeId: string | null;
  sessionIds: string[];
};

function captureSignOutScope(clerk: DeviceAccountsClerk | null): SignOutScope {
  const activeId = clerk ? activeDeviceSessionId(clerk) : null;
  const sessionIds = new Set(clerk?.client?.signedInSessions.map((session) => session.id));
  if (activeId) sessionIds.add(activeId);
  return { clerk, activeId, sessionIds: [...sessionIds] };
}

function stillOnEndingSession(scope: SignOutScope): boolean {
  const activeNow = scope.clerk ? activeDeviceSessionId(scope.clerk) : null;
  return activeNow === scope.activeId;
}

function hasCapturedDeviceSession(clerk: DeviceAccountsClerk, sessionId: string): boolean {
  return (
    activeDeviceSessionId(clerk) === sessionId ||
    clerk.client?.signedInSessions.some((session) => session.id === sessionId) === true
  );
}

async function revokeAskIntentForAccount(
  capturedAuthTokenPromise: Promise<string | null>,
  siriTarget: AskIntentSignOutTarget,
) {
  try {
    const token = (await capturedAuthTokenPromise.catch(() => null)) ?? '';
    await revokeAskIntentForSignOut(token, siriTarget);
  } catch (err) {
    console.warn('[auth] Ask from Siri teardown on sign-out failed:', err);
  }
}

async function retireCloudCredentials(
  capturedAuthTokenPromise: Promise<string | null>,
  pushEnding: PushSessionEnding,
  siriTarget: AskIntentSignOutTarget,
) {
  try {
    const capturedAuthToken = await capturedAuthTokenPromise.catch(() => null);
    await releasePushDeviceForSignOut(capturedAuthToken, pushEnding);
  } catch (err) {
    console.warn('[auth] push-token teardown on sign-out failed:', err);
  }

  await revokeAskIntentForAccount(capturedAuthTokenPromise, siriTarget);
}

type SetAuthState = (partial: Partial<AuthState>) => void;

function unsentWorkOnSignOut(
  clerkUserId: string | null,
  options: SignOutOptions | undefined,
): ClearCloudAccountOptions {
  const ownerId = recordedCloudAccountOwnerId() ?? clerkUserId;
  return options?.keepUnsentWork ? { sessionEndedFor: ownerId } : { unsentWorkOwnerId: ownerId };
}

function retireActiveCloudAccount(set: SetAuthState, unsentWork: ClearCloudAccountOptions) {
  set({
    isLoading: false,
    isClerkSignedIn: false,
    clerkUserId: null,
  });
  invalidateCloudAccount();
  clearLocalCloudAccountState(unsentWork);
}

async function endEveryDeviceSession(
  set: SetAuthState,
  capturedAuthTokenPromise: Promise<string | null>,
  scope: SignOutScope,
  pushEnding: PushSessionEnding,
  siriTarget: AskIntentSignOutTarget,
  unsentWork: ClearCloudAccountOptions = {},
): Promise<SignOutResult> {
  markSignOutPending();
  const refused = markEveryClerkSessionLoggedOut(scope.sessionIds);
  retireActiveCloudAccount(set, unsentWork);
  await refused;

  await retireCloudCredentials(capturedAuthTokenPromise, pushEnding, siriTarget);

  return endCapturedDeviceSessions(scope);
}

/**
 * Clerk reports a log-out as done when it could not reach the server, so what
 * its client still lists is the only sign that a session did not end.
 */
async function endCapturedDeviceSessions(scope: SignOutScope): Promise<SignOutResult> {
  const { clerk, sessionIds } = scope;
  const replaced = () => {
    const activeId = clerk ? activeDeviceSessionId(clerk) : null;
    return activeId !== null && !sessionIds.includes(activeId);
  };
  markSignOutPending();
  await markClerkSessionsLoggedOut(sessionIds);
  if (clerk) {
    for (const sessionId of sessionIds) {
      if (replaced()) break;
      if (!hasCapturedDeviceSession(clerk, sessionId)) continue;
      try {
        await endDeviceSession(clerk, sessionId);
      } catch (error) {
        console.warn('[auth] a captured session could not be ended:', error);
      }
    }
  }
  if (replaced()) {
    clearSignOutPending();
    return { serverConfirmed: true };
  }
  const serverConfirmed =
    Boolean(clerk?.client) && !sessionIds.some((id) => hasCapturedDeviceSession(clerk!, id));
  if (!serverConfirmed || sessionIds.length === 0) {
    try {
      await forgetClerkCredential();
    } catch (error) {
      console.warn('[auth] the stored credential could not be cleared yet:', error);
      return { serverConfirmed };
    }
  }
  clearSignOutPending();
  return { serverConfirmed };
}

function wasInCloudMode(): boolean {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { useChatAppModeStore } = require('@/src/features/chat/store/appModeStore');
  /* eslint-enable @typescript-eslint/no-require-imports */
  return useChatAppModeStore.getState().appMode === 'cloud';
}

interface RestorableCloudAccount {
  ownerId: string | null;
  clerkUserId: string | null;
  isClerkSignedIn: boolean;
  cloudUnlocked: boolean;
  appMode: 'local' | 'cloud';
}

function captureRestorableCloudAccount(
  state: Pick<AuthState, 'clerkUserId' | 'isClerkSignedIn'>,
): RestorableCloudAccount {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { useChatAppModeStore } = require('@/src/features/chat/store/appModeStore');
  const { useWaitlistStore } = require('@/src/features/waitlist/store');
  /* eslint-enable @typescript-eslint/no-require-imports */
  return {
    ownerId: captureCloudAccountEpoch()?.ownerId ?? null,
    clerkUserId: state.clerkUserId,
    isClerkSignedIn: state.isClerkSignedIn,
    cloudUnlocked: useWaitlistStore.getState().cloudUnlocked,
    appMode: useChatAppModeStore.getState().appMode,
  };
}

function restoreCloudAccount(previous: RestorableCloudAccount) {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { useChatAppModeStore } = require('@/src/features/chat/store/appModeStore');
  const { useWaitlistStore } = require('@/src/features/waitlist/store');
  const { startCloudSyncLoop } = require('@/services/cloudSyncEngine');
  /* eslint-enable @typescript-eslint/no-require-imports */
  if (previous.ownerId) {
    activateCloudAccount(previous.ownerId);
    startCloudSyncLoop();
  }
  useWaitlistStore.getState().setCloudAccess(previous.cloudUnlocked);
  useChatAppModeStore.getState().setAppMode(previous.appMode);
}

export const useAuthStore = create<AuthState>()((set, get) => ({
  isLoading: true,
  isInitialized: false,
  isClerkSignedIn: false,
  clerkUserId: null,
  isClerkLoaded: false,

  setClerkSignedIn: (value: boolean) => {
    set((state) => {
      if (state.isClerkSignedIn === value) return state;
      return { isClerkSignedIn: value };
    });
  },

  setClerkUserId: (value: string | null) => {
    set((state) => {
      if (state.clerkUserId === value) return state;
      return { clerkUserId: value };
    });
  },

  setClerkLoaded: (value: boolean) => {
    set((state) => {
      if (state.isClerkLoaded === value) return state;
      return { isClerkLoaded: value };
    });
  },

  initialize: async () => {
    set({
      isLoading: false,
      isInitialized: true,
    });
  },

  signOut: async (options) => {
    const unsentWork = unsentWorkOnSignOut(get().clerkUserId, options);
    const pushEnding = markPushSessionEnding();
    const siriTarget = captureAskIntentForSignOut();
    const capturedAuthTokenPromise = getAuthToken();
    const clerk = getDeviceAccountsClerk();
    const scope = captureSignOutScope(clerk);
    const handover = planSignOutHandover(readDeviceAccounts(clerk));
    if (!clerk || !handover) {
      return endEveryDeviceSession(
        set,
        capturedAuthTokenPromise,
        scope,
        pushEnding,
        siriTarget,
        unsentWork,
      );
    }

    const continueInCloud = wasInCloudMode();
    retireActiveCloudAccount(set, unsentWork);
    const capturedAuthToken = await capturedAuthTokenPromise.catch(() => null);
    try {
      await releasePushDeviceForSignOut(capturedAuthToken, pushEnding);
    } catch (err) {
      console.warn('[auth] could not release the push registration for the hand-over:', err);
      await retireCloudCredentials(Promise.resolve(capturedAuthToken), pushEnding, siriTarget);
      return endCapturedDeviceSessions(scope);
    }
    await revokeAskIntentForAccount(Promise.resolve(capturedAuthToken), siriTarget);

    if (!stillOnEndingSession(scope)) return { serverConfirmed: true };
    if (continueInCloud) stagePostAuthIntent(CLOUD_CHAT_POST_AUTH_INTENT);
    try {
      await activateDeviceSession(clerk, handover.next.sessionId);
    } catch (err) {
      if (activeDeviceSessionId(clerk) !== handover.next.sessionId) {
        if (!stillOnEndingSession(scope)) return { serverConfirmed: true };
        console.warn('[auth] could not continue on the remaining account:', err);
        clearPostAuthIntent();
        return endCapturedDeviceSessions(scope);
      }
    }
    if (
      activeDeviceSessionId(clerk) !== handover.next.sessionId ||
      !hasCapturedDeviceSession(clerk, handover.ending.sessionId)
    ) {
      return { serverConfirmed: true };
    }
    try {
      await endDeviceSession(clerk, handover.ending.sessionId);
      const serverConfirmed = !hasCapturedDeviceSession(clerk, handover.ending.sessionId);
      if (!serverConfirmed) await markClerkSessionsLoggedOut([handover.ending.sessionId]);
      return { serverConfirmed };
    } catch (err) {
      throw new DeviceAccountError(deviceAccountErrorMessage(err, 'sign-out'));
    }
  },

  signOutAllAccounts: async () => {
    const pushEnding = markPushSessionEnding();
    const siriTarget = captureAskIntentForSignOut();
    const scope = captureSignOutScope(getDeviceAccountsClerk());
    return endEveryDeviceSession(set, getAuthToken(), scope, pushEnding, siriTarget);
  },

  switchAccount: async (sessionId: string) => {
    const clerk = getDeviceAccountsClerk();
    const accounts = readDeviceAccounts(clerk);
    if (!clerk || !accounts.multiSession) {
      throw new DeviceAccountError('This device can hold only one account.');
    }
    const target = accounts.accounts.find((account) => account.sessionId === sessionId);
    if (!target) {
      throw new DeviceAccountError('That account is no longer signed in on this device.');
    }
    if (target.active) return;

    const previousSessionId = activeDeviceSessionId(clerk);
    const capturedAuthToken = await getAuthToken().catch(() => null);
    try {
      await releasePushDeviceForAccountChange(capturedAuthToken);
    } catch (err) {
      requestPushReregistration();
      throw new DeviceAccountError(deviceAccountErrorMessage(err, 'switch'));
    }

    const siriTarget = captureAskIntentForSignOut();
    const previous = captureRestorableCloudAccount(get());
    set({ isClerkSignedIn: false, clerkUserId: null });
    invalidateCloudAccount();
    clearLocalCloudAccountState({ keepUnsentWork: true });

    const restorePreviousAccount = () => {
      clearPostAuthIntent();
      if (previousSessionId === null || activeDeviceSessionId(clerk) !== previousSessionId) return;
      restoreAskIntentAfterCapture(siriTarget);
      restoreCloudAccount(previous);
      set({ isClerkSignedIn: previous.isClerkSignedIn, clerkUserId: previous.clerkUserId });
      requestPushReregistration();
    };

    if (previous.appMode === 'cloud') stagePostAuthIntent(CLOUD_CHAT_POST_AUTH_INTENT);
    try {
      await activateDeviceSession(clerk, target.sessionId);
    } catch (err) {
      if (activeDeviceSessionId(clerk) !== target.sessionId) {
        restorePreviousAccount();
        throw new DeviceAccountError(deviceAccountErrorMessage(err, 'switch'));
      }
    }

    clearUnsentCloudWork(previous.ownerId);
    void revokeAskIntentForAccount(Promise.resolve(capturedAuthToken), siriTarget);
  },
}));
