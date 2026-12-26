import { create } from 'zustand';
import { TIMEOUTS } from '@/lib/constants';
import { storage } from '@/lib/mmkv';
import type { PushNotificationAccountContext } from '@/services/notifications';
import { readPendingSignOut } from '@/src/features/auth/services/pendingSignOut';
import { pushRegistrationPostsSettled } from '@/services/pushRegistrationPosts';
import {
  PushTokenCleanupCredentialRejectedError,
  releasePushDeviceRegistration,
  type PushDeviceRelease,
} from '@/src/features/auth/services/signOutPushTokenCleanup';

export type ClerkTokenResolver = () => Promise<string | null>;

interface PushRegistrationRequestState {
  heldForUserId: string | null;
  generation: number;
}

export const usePushRegistrationRequestStore = create<PushRegistrationRequestState>(() => ({
  heldForUserId: null,
  generation: 0,
}));

export function holdPushRegistrationFor(userId: string): void {
  usePushRegistrationRequestStore.setState({ heldForUserId: userId });
}

export function clearPushRegistrationHold(): void {
  usePushRegistrationRequestStore.setState({ heldForUserId: null });
}

export function requestPushReregistration(): void {
  usePushRegistrationRequestStore.setState((state) => ({
    heldForUserId: null,
    generation: state.generation + 1,
  }));
}

interface PushTokenOwnerBinding {
  ownerId: string;
  generation: number;
  controller: AbortController;
  getToken: ClerkTokenResolver;
  capturedToken: Promise<string | null>;
  published: boolean;
  suspended: boolean;
  released: boolean;
  /** Its session signed out: every release, retries included, must end that session on the server. */
  endsSession: boolean;
  inheritedCleanupToken: Promise<string | null> | null;
}

function mayHaveRegistered(binding: PushTokenOwnerBinding): boolean {
  return binding.published || binding.inheritedCleanupToken !== null;
}

/**
 * Accounts whose hold on this phone's push registration may still stand on the
 * server: their release failed, or their captured credential had expired by
 * the time it was retried. Kept across restarts. Only a later successful
 * registration of this phone, which the server gives to the account now signed
 * in, settles them; until then pushes for those accounts can still arrive here.
 */
const PENDING_RELEASE_KEY = 'push.pending-device-release.v1';

function readPendingReleases(): string[] {
  try {
    const raw = storage.getString(PENDING_RELEASE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function writePendingReleases(ownerIds: readonly string[]): void {
  try {
    if (ownerIds.length === 0) storage.delete(PENDING_RELEASE_KEY);
    else storage.set(PENDING_RELEASE_KEY, JSON.stringify([...new Set(ownerIds)]));
  } catch (error) {
    console.warn('[push] could not record a pending device release:', error);
  }
}

function markReleasePending(ownerId: string): void {
  const pending = readPendingReleases();
  if (!pending.includes(ownerId)) writePendingReleases([...pending, ownerId]);
}

function markReleased(ownerId: string): void {
  const pending = readPendingReleases();
  if (pending.includes(ownerId)) writePendingReleases(pending.filter((id) => id !== ownerId));
}

/**
 * While the server still holds this phone for an account that left, the
 * phone's own push token is retired so that account's notifications stop
 * reaching the lock screen. Not while an account now on this phone has
 * registered, whose token that would also retire.
 */
async function stopDeliveryWhileReleasePending(): Promise<void> {
  if (readPendingReleases().length === 0) return;
  if (activeBinding && mayHaveRegistered(activeBinding)) return;
  await stopDeliveryToThisPhone();
}

async function stopDeliveryToThisPhone(): Promise<void> {
  try {
    // Loaded here: the notification service pulls in its own stores, and every
    // screen that reads device accounts imports this module.
    const { stopPushDeliveryToThisDevice } = await import('@/services/notifications');
    await stopPushDeliveryToThisDevice();
  } catch (error) {
    console.warn('[push] could not retire this phone push token:', error);
  }
}

/** An account left this phone while nothing could be released, so the next launch retires the token. */
export function owePushDeviceRelease(ownerId: string): void {
  markReleasePending(ownerId);
}

export function pendingPushDeviceReleases(): readonly string[] {
  return readPendingReleases();
}

/** This phone was registered again, so no earlier account holds it on the server any more. */
export function settlePendingPushDeviceReleases(): void {
  writePendingReleases([]);
}

let activeBinding: PushTokenOwnerBinding | null = null;
let lifecycleGeneration = 0;
let cleanupQueue: PushTokenOwnerBinding[] = [];
let cleanupTail: Promise<void> = Promise.resolve();

function normalizedToken(token: string | null): string | null {
  const value = token?.trim();
  return value ? value : null;
}

function captureToken(getToken: ClerkTokenResolver): Promise<string | null> {
  try {
    return getToken().then(normalizedToken, () => null);
  } catch {
    return Promise.resolve(null);
  }
}

function bindingIsCurrent(binding: PushTokenOwnerBinding): boolean {
  return (
    activeBinding === binding &&
    lifecycleGeneration === binding.generation &&
    !binding.suspended &&
    !binding.controller.signal.aborted
  );
}

function enqueueCleanup(binding: PushTokenOwnerBinding | null): Promise<void> {
  if (binding && !cleanupQueue.includes(binding)) {
    cleanupQueue.push(binding);
  }

  // Every queued account is tried on each drain. One that fails stays queued,
  // in order, for the next drain, and the drain rejects with the first failure
  // after trying the rest, so one unreachable server never strands the others.
  // A credential the server rejects cannot be retried, so that account leaves
  // the queue but stays recorded as pending, not as released.
  const drain = cleanupTail
    .catch(() => undefined)
    .then(async () => {
      const attempted = [...cleanupQueue];
      const failed: PushTokenOwnerBinding[] = [];
      let firstFailure: unknown = null;
      for (const queuedBinding of attempted) {
        if (queuedBinding.released) continue;
        try {
          const token =
            (await queuedBinding.capturedToken) ?? (await queuedBinding.inheritedCleanupToken);
          if (token) {
            await releasePushDeviceRegistration(
              token,
              queuedBinding.endsSession ? 'session' : 'device',
            );
            markReleased(queuedBinding.ownerId);
          } else if (mayHaveRegistered(queuedBinding)) {
            markReleasePending(queuedBinding.ownerId);
          }
        } catch (error) {
          markReleasePending(queuedBinding.ownerId);
          if (!(error instanceof PushTokenCleanupCredentialRejectedError)) {
            failed.push(queuedBinding);
            firstFailure ??= error;
          }
        }
      }
      cleanupQueue = [...failed, ...cleanupQueue.filter((binding) => !attempted.includes(binding))];
      await stopDeliveryWhileReleasePending();
      if (firstFailure !== null) throw firstFailure;
    });
  cleanupTail = drain;
  return drain;
}

/**
 * Null while a log out of the account has no answer yet: this phone stays off its notifications,
 * whatever asks for them, until the account is known to be signed in.
 */
export async function beginPushTokenAccountSession(
  ownerId: string,
  getToken: ClerkTokenResolver,
): Promise<PushNotificationAccountContext | null> {
  const normalizedOwnerId = ownerId.trim();
  if (!normalizedOwnerId) {
    throw new Error('Push-token registration requires a non-empty Clerk user id');
  }

  if (readPendingSignOut()?.ownerId === normalizedOwnerId) return null;

  const previousBinding = activeBinding;
  previousBinding?.controller.abort();

  const binding: PushTokenOwnerBinding = {
    ownerId: normalizedOwnerId,
    generation: ++lifecycleGeneration,
    controller: new AbortController(),
    getToken,
    capturedToken: captureToken(getToken),
    published: false,
    suspended: false,
    released: false,
    endsSession: false,
    inheritedCleanupToken:
      previousBinding?.ownerId === normalizedOwnerId
        ? previousBinding.published
          ? previousBinding.capturedToken
          : previousBinding.inheritedCleanupToken
        : null,
  };
  activeBinding = binding;

  const cleanup =
    previousBinding && previousBinding.ownerId !== normalizedOwnerId
      ? enqueueCleanup(previousBinding)
      : enqueueCleanup(null);
  // A cleanup that still fails stays queued and recorded as pending. It does
  // not keep this account from registering, which is what moves the phone's
  // registration to this account; holding this account back would leave the
  // earlier account's registration in place for the whole process instead.
  await cleanup.catch((error: unknown) => {
    console.warn('[push] the previous account could not be released from this device yet:', error);
  });
  if (!bindingIsCurrent(binding)) return null;

  const initialToken = await binding.capturedToken;
  if (!initialToken || !bindingIsCurrent(binding)) return null;

  binding.published = true;
  return {
    ownerId: binding.ownerId,
    signal: binding.controller.signal,
    isCurrent: () => bindingIsCurrent(binding),
    getAuthToken: async () => {
      if (!bindingIsCurrent(binding)) return null;
      const token = await captureToken(binding.getToken);
      return bindingIsCurrent(binding) ? token : null;
    },
  };
}

async function releaseBinding(
  binding: PushTokenOwnerBinding | null,
  authToken: string | null,
  release: PushDeviceRelease,
  surfaceProof?: string | null,
): Promise<void> {
  if (binding) {
    binding.suspended = true;
    if (release === 'session') binding.endsSession = true;
  }
  await pushRegistrationPostsSettled();
  try {
    if (!authToken) {
      throw new Error('The push registration cannot be released without the account credential');
    }
    await (surfaceProof
      ? releasePushDeviceRegistration(authToken, release, surfaceProof)
      : releasePushDeviceRegistration(authToken, release));
  } catch (error) {
    // A sign-out whose release did not reach the server is owed: the queue
    // retries it as a session release when this account leaves the phone,
    // and until one succeeds this phone's push token is retired.
    if (binding && release === 'session' && mayHaveRegistered(binding)) {
      markReleasePending(binding.ownerId);
    }
    throw error;
  }
  if (binding) {
    binding.released = true;
    markReleased(binding.ownerId);
  }
}

export function releasePushDeviceForAccountChange(
  authToken: string | null,
  release: PushDeviceRelease = 'device',
): Promise<void> {
  return releaseBinding(activeBinding, authToken, release);
}

/**
 * Called synchronously when a sign-out starts, before the signed-in state
 * changes. The layout clears the account's binding as soon as that state
 * changes, possibly before the sign-out's own release runs, so the binding is
 * marked here and returned: whichever release reaches it first, the
 * sign-out's or the queue's, ends its session on the server, and a failed one
 * stays owed. The sign-out passes the result back to its release, so a
 * binding another account opened meanwhile is never touched.
 */
export function markPushSessionEnding(): { readonly binding: PushTokenOwnerBinding | null } {
  const binding = activeBinding;
  if (binding) {
    binding.suspended = true;
    binding.endsSession = true;
  }
  return { binding };
}

export type PushSessionEnding = ReturnType<typeof markPushSessionEnding>;

/** What the leaving account proves itself with, read while its session is still alive. */
export interface SignOutCredential {
  token: string | null;
  surfaceProof: string | null;
}

/**
 * Takes this phone off the account's notifications while its log out is under way. The phone's own
 * push token is retired first, which needs no server of ours, and the release is written down, so an
 * app closed in the middle finishes it. The server is told as well, but only that the account left
 * the phone: once told that the session ended it refuses every later registration of that session,
 * which may turn out to be alive.
 */
export async function holdPushForSignOut(
  ending: PushSessionEnding,
  credential: Promise<SignOutCredential>,
): Promise<void> {
  const { binding } = ending;
  if (!binding || !mayHaveRegistered(binding)) return;
  markReleasePending(binding.ownerId);
  const tellServer = async () => {
    const { token, surfaceProof } = await credential;
    if (!token) return;
    await pushRegistrationPostsSettled();
    await releasePushDeviceRegistration(token, 'device', surfaceProof);
  };
  await Promise.all([
    stopDeliveryToThisPhone(),
    tellServer().catch((error: unknown) => {
      console.warn('[push] the server still holds this phone for the leaving account:', error);
    }),
  ]);
}

/**
 * The session is alive after all: this phone registers for its account again, also when the log out
 * was started before a restart and nothing here is bound to the account yet.
 */
export async function resumePushAfterSignOut(
  held: Promise<void>,
  isStillOnScreen: () => boolean,
): Promise<void> {
  let deadline: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    held,
    new Promise<void>((resolve) => {
      deadline = setTimeout(resolve, TIMEOUTS.SIGN_OUT_CLEANUP);
    }),
  ]);
  clearTimeout(deadline);
  if (isStillOnScreen()) requestPushReregistration();
}

/** The release a sign-out makes: it also ends the session's registration on the server. */
export function releasePushDeviceForSignOut(
  { token, surfaceProof }: SignOutCredential,
  ending: PushSessionEnding,
): Promise<void> {
  return releaseBinding(ending.binding, token, 'session', surfaceProof);
}

export async function clearPushTokenAccountSession(): Promise<void> {
  const previousBinding = activeBinding;
  activeBinding = null;
  lifecycleGeneration += 1;
  previousBinding?.controller.abort();
  await enqueueCleanup(previousBinding);
}

export function __resetPushTokenAccountLifecycleForTests(): void {
  usePushRegistrationRequestStore.setState({ heldForUserId: null, generation: 0 });
  activeBinding?.controller.abort();
  activeBinding = null;
  lifecycleGeneration += 1;
  cleanupQueue = [];
  cleanupTail = Promise.resolve();
}
