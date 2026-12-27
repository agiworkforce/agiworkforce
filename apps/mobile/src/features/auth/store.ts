import { AppState } from 'react-native';
import { create } from 'zustand';
import { getAuthToken } from '@/services/authSession';
import {
  SessionNotEndedError,
  clerkSessionIds,
  endClerkSessions,
  forgetClerkSessions,
  readSessionState,
  type ClientJson,
} from '@/services/endClerkSession';
import { getClerkSurfaceToken } from '@/src/integrations/clerk';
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
  isLoggedOutClerkSession,
  markClerkSessionsLoggedOut,
} from '@/src/features/auth/services/clerkSessionRecord';
import {
  CLOUD_CHAT_POST_AUTH_INTENT,
  clearPostAuthIntent,
  stagePostAuthIntent,
} from '@/src/features/auth/services/postAuthIntent';
import {
  beginPendingSignOut,
  endPendingSignOut,
  readPendingSignOut,
} from '@/src/features/auth/services/pendingSignOut';
import {
  holdPushForSignOut,
  markPushSessionEnding,
  releasePushDeviceForAccountChange,
  releasePushDeviceForSignOut,
  requestPushReregistration,
  resumePushAfterSignOut,
  type PushSessionEnding,
  type SignOutCredential,
} from '@/src/features/auth/services/pushTokenAccountLifecycle';
import { forgetIdleRecordOfSessions } from '@/src/features/auth/services/sessionIdleLimit';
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
  getDeviceAccountsClerk,
  planSignOutHandover,
  readDeviceAccounts,
  type DeviceAccountsClerk,
} from '@/src/features/accounts/deviceAccounts';

interface SignOutOptions {
  /** For a log out the person did not ask for: their unsent words wait for them. */
  keepUnsentWork?: boolean;
  /** One session of this device instead of the one on screen. */
  sessionId?: string;
  /** Our server has ended the session, so it is over even when the sign-in service cannot say so. */
  endedByServer?: boolean;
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
  /**
   * Ends one session of this device. Rejects, with the reason in words and with nothing changed,
   * when the session is alive or nobody could say. In the second case the app keeps asking, and
   * follows by itself when the session turns out to be over.
   */
  signOut: (options?: SignOutOptions) => Promise<void>;
  /** Tries the last log out that failed again. It never touches an account that signed in since. */
  finishSignOut: () => Promise<void>;
  /** `regardless` is for an erase: this device forgets every account, whoever could be asked. */
  signOutAllAccounts: (options?: { regardless?: boolean }) => Promise<void>;
  /** Looks up what became of a log out that was under way when the app was closed. */
  settleInterruptedSignOut: () => void;
  /** Ends sessions this device already logged out of, when the identity SDK brings them back. */
  endLoggedOutSessions: () => Promise<void>;
  switchAccount: (sessionId: string) => Promise<void>;
}

const CREDENTIAL_LIMIT_MS = 2_000;
const HANDOVER_LIMIT_MS = 8_000;
const ASK_AGAIN_MS = [5_000, 15_000, 30_000, 60_000] as const;

interface Leaving {
  sessionIds: string[];
  /** The account whose data is on this device, when its session is among those that end. */
  ownerId: string | null;
  everyAccount: boolean;
  unsentWork: ClearCloudAccountOptions;
  /** When this device forgets the account although its session was not seen to end. */
  regardless: 'never' | 'when-unknown' | 'always';
}

interface LeavingProof {
  push: PushSessionEnding;
  credential: SignOutCredential;
}

const NO_CREDENTIAL: SignOutCredential = { token: null, surfaceProof: null };
const NO_PROOF: LeavingProof = { push: { binding: null }, credential: NO_CREDENTIAL };

type SetAuthState = (partial: Partial<AuthState>) => void;

/** Offline the identity SDK retries a token for minutes, and no log out waits for that. */
async function captureCredential(): Promise<SignOutCredential> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<SignOutCredential>((resolve) => {
    timer = setTimeout(() => resolve(NO_CREDENTIAL), CREDENTIAL_LIMIT_MS);
  });
  const captured = (async () => {
    const token = await getAuthToken();
    return token ? { token, surfaceProof: await getClerkSurfaceToken() } : NO_CREDENTIAL;
  })().catch(() => NO_CREDENTIAL);
  try {
    return await Promise.race([captured, late]);
  } finally {
    clearTimeout(timer);
  }
}

async function revokeAskIntentForAccount(
  { token, surfaceProof }: SignOutCredential,
  siriTarget: AskIntentSignOutTarget,
) {
  try {
    await revokeAskIntentForSignOut(token ?? '', siriTarget, surfaceProof);
  } catch (err) {
    console.warn('[auth] Ask from Siri teardown on sign-out failed:', err);
  }
}

async function retireCloudCredentials(
  { push, credential }: LeavingProof,
  siriTarget: AskIntentSignOutTarget,
) {
  try {
    await releasePushDeviceForSignOut(credential, push);
  } catch (err) {
    console.warn('[auth] push-token teardown on sign-out failed:', err);
  }
  await revokeAskIntentForAccount(credential, siriTarget);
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

function describeLeaving(
  clerk: DeviceAccountsClerk | null,
  sessionIds: string[],
  options: SignOutOptions & { everyAccount?: boolean; regardless?: boolean },
): Leaving {
  const shown = clerk ? activeDeviceSessionId(clerk) : null;
  const leavesScreen = shown === null || sessionIds.includes(shown);
  const ownerId = leavesScreen
    ? (recordedCloudAccountOwnerId() ?? useAuthStore.getState().clerkUserId)
    : null;
  let unsentWork: ClearCloudAccountOptions = {};
  if (options.keepUnsentWork) unsentWork = { sessionEndedFor: ownerId };
  else if (!options.everyAccount) unsentWork = { unsentWorkOwnerId: ownerId };
  return {
    sessionIds,
    ownerId,
    everyAccount: options.everyAccount === true,
    unsentWork,
    regardless: options.regardless ? 'always' : options.endedByServer ? 'when-unknown' : 'never',
  };
}

/**
 * No log out holds this phone off the account any more. It registers again if the account is on
 * screen, and somebody else who is on screen by now keeps their own registration.
 */
async function letPushComeBack({ ownerId }: Leaving, held: Promise<void>): Promise<void> {
  const heldFor = readPendingSignOut()?.ownerId ?? ownerId;
  endPendingSignOut();
  await resumePushAfterSignOut(
    held,
    () => heldFor !== null && useAuthStore.getState().clerkUserId === heldFor,
  );
}

let running: { sessionIds: readonly string[]; end: Promise<void> } | null = null;
let stopAsking: (() => void) | null = null;
let unfinishedSignOut: (() => Promise<void>) | null = null;
let endingLoggedOut = false;

/** One log out at a time: a second one for the same sessions gets the answer of the first. */
async function leave(set: SetAuthState, leaving: Leaving): Promise<void> {
  while (running) {
    const { sessionIds, end } = running;
    const joins = leaving.sessionIds.every((id) => sessionIds.includes(id));
    try {
      await end;
      if (joins) return;
    } catch (error) {
      if (joins && leaving.regardless === 'never') throw error;
    }
  }
  const end = attemptToLeave(set, leaving).finally(() => {
    running = null;
  });
  running = { sessionIds: leaving.sessionIds, end };
  await end;
}

/**
 * The sign-in service is asked first, and only once it says that the session is over does this
 * device forget the account. Our own server is told last, and nothing waits for it.
 */
async function attemptToLeave(set: SetAuthState, leaving: Leaving): Promise<void> {
  const { sessionIds, ownerId, unsentWork } = leaving;
  stopAsking?.();
  unfinishedSignOut = null;
  const clerk = getDeviceAccountsClerk();
  const push = ownerId === null ? NO_PROOF.push : markPushSessionEnding();
  const captured = ownerId === null ? Promise.resolve(NO_CREDENTIAL) : captureCredential();
  if (sessionIds.length > 0) {
    beginPendingSignOut({
      sessionIds,
      ownerId,
      keepUnsentWork: Boolean(unsentWork.sessionEndedFor),
    });
  }
  const held = holdPushForSignOut(push, captured);
  const proof: LeavingProof = { push, credential: await captured };

  let client: ClientJson | null = null;
  try {
    if (clerk) client = await endClerkSessions(clerk, sessionIds);
  } catch (error) {
    const alive = error instanceof SessionNotEndedError && error.session !== 'unknown';
    if (leaving.regardless === 'always' || (leaving.regardless === 'when-unknown' && !alive)) {
      console.warn('[auth] this device leaves a session nobody saw end:', error);
      if (leaving.regardless === 'always') await markClerkSessionsLoggedOut(sessionIds);
    } else {
      unfinishedSignOut = () => leave(set, leaving);
      if (alive || !clerk) {
        void letPushComeBack(leaving, held);
      } else {
        askUntilKnown(set, clerk, leaving, proof, held);
      }
      throw error instanceof DeviceAccountError
        ? error
        : new DeviceAccountError(deviceAccountErrorMessage(error, 'sign-out'), !alive);
    }
  }
  await finishLeaving(set, clerk, leaving, client, proof);
}

async function finishLeaving(
  set: SetAuthState,
  clerk: DeviceAccountsClerk | null,
  leaving: Leaving,
  client: ClientJson | null,
  proof: LeavingProof,
): Promise<void> {
  const { sessionIds, everyAccount, unsentWork } = leaving;
  unfinishedSignOut = null;
  if (leaving.ownerId !== null) forgetIdleRecordOfSessions(leaving.ownerId, sessionIds);
  const shown = clerk ? activeDeviceSessionId(clerk) : null;
  if (clerk && shown !== null && !sessionIds.includes(shown)) {
    // Somebody else is on screen, or the same account signed in anew: only the list of accounts
    // changes.
    await forgetClerkSessions(clerk, client, sessionIds);
    await letPushComeBack(leaving, Promise.resolve());
    return;
  }

  const siriTarget = captureAskIntentForSignOut();
  const { clerkUserId, isClerkSignedIn } = useAuthStore.getState();
  const stillHere =
    isClerkSignedIn || clerkUserId !== null || recordedCloudAccountOwnerId() !== null;
  const continueInCloud = wasInCloudMode();
  const handover = clerk && !everyAccount ? planSignOutHandover(readDeviceAccounts(clerk)) : null;
  if (stillHere) retireActiveCloudAccount(set, unsentWork);
  endPendingSignOut();
  if (clerk) {
    if (handover) await continueAs(clerk, handover.next.sessionId, continueInCloud);
    await forgetClerkSessions(clerk, client, sessionIds);
  }
  const retired = retireCloudCredentials(proof, siriTarget);
  // An erase goes on to remove the device id this still sends.
  if (leaving.regardless === 'always') await retired;
}

/** The other account stays signed in here whether or not it can be opened right now. */
async function continueAs(
  clerk: DeviceAccountsClerk,
  sessionId: string,
  continueInCloud: boolean,
): Promise<void> {
  if (continueInCloud) stagePostAuthIntent(CLOUD_CHAT_POST_AUTH_INTENT);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, HANDOVER_LIMIT_MS);
  });
  try {
    await Promise.race([activateDeviceSession(clerk, sessionId), late]);
  } catch (err) {
    if (activeDeviceSessionId(clerk) === sessionId) return;
    console.warn('[auth] could not continue on the remaining account:', err);
    clearPostAuthIntent();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Nobody answered, so the request may have ended the session. Asks again until somebody can say:
 * notifications stay off and nothing is cleared until then.
 */
function askUntilKnown(
  set: SetAuthState,
  clerk: DeviceAccountsClerk,
  leaving: Leaving,
  proof: LeavingProof,
  held: Promise<void>,
  now = false,
): void {
  let stopped = false;
  let asking = false;
  let asked = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    appState.remove();
    if (stopAsking === stop) stopAsking = null;
  };
  const askLater = () => {
    const pause = ASK_AGAIN_MS[Math.min(asked, ASK_AGAIN_MS.length - 1)];
    asked += 1;
    timer = setTimeout(() => void ask(), pause);
  };
  const ask = async () => {
    if (stopped || asking) return;
    asking = true;
    clearTimeout(timer);
    const state = await readSessionState(clerk, leaving.sessionIds);
    asking = false;
    if (stopped) return;
    if (state.is === 'unknown') {
      askLater();
      return;
    }
    stop();
    if (state.is === 'alive') {
      await letPushComeBack(leaving, held);
      return;
    }
    await finishLeaving(set, clerk, leaving, state.client, proof);
  };
  const appState = AppState.addEventListener('change', (next) => {
    if (next === 'active') void ask();
  });
  stopAsking = stop;
  if (now) void ask();
  else askLater();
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

  signOut: async (options = {}) => {
    const clerk = getDeviceAccountsClerk();
    const sessionId = options.sessionId ?? (clerk ? activeDeviceSessionId(clerk) : null);
    await leave(set, describeLeaving(clerk, sessionId ? [sessionId] : [], options));
  },

  finishSignOut: async () => {
    const again = unfinishedSignOut;
    unfinishedSignOut = null;
    await again?.();
  },

  signOutAllAccounts: async ({ regardless = false } = {}) => {
    const clerk = getDeviceAccountsClerk();
    const sessionIds = clerk ? clerkSessionIds(clerk) : [];
    await leave(set, describeLeaving(clerk, sessionIds, { everyAccount: true, regardless }));
  },

  settleInterruptedSignOut: () => {
    const pending = readPendingSignOut();
    const clerk = getDeviceAccountsClerk();
    if (!pending || !clerk || running || stopAsking) return;
    const leaving = describeLeaving(clerk, pending.sessionIds, {
      keepUnsentWork: pending.keepUnsentWork,
    });
    askUntilKnown(set, clerk, leaving, NO_PROOF, Promise.resolve(), true);
  },

  endLoggedOutSessions: async () => {
    const clerk = getDeviceAccountsClerk();
    if (!clerk || endingLoggedOut) return;
    const sessionIds = clerkSessionIds(clerk).filter(isLoggedOutClerkSession);
    if (sessionIds.length === 0) return;
    endingLoggedOut = true;
    try {
      const client = await endClerkSessions(clerk, sessionIds);
      await forgetClerkSessions(clerk, client, sessionIds);
    } catch (error) {
      console.warn('[auth] a logged-out session could not be ended yet:', error);
      setTimeout(() => void get().endLoggedOutSessions(), ASK_AGAIN_MS[1]);
    } finally {
      endingLoggedOut = false;
    }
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
    void revokeAskIntentForAccount({ token: capturedAuthToken, surfaceProof: null }, siriTarget);
  },
}));
