'use client';

import { useAuth, useClerk, useSession as useProviderSession, useUser } from '@clerk/nextjs';
import type { SessionVerificationResource } from '@clerk/nextjs/types';
import { useCallback, useMemo, useRef } from 'react';
import type { AuthProviderId } from '@agiworkforce/client-runtime';
import { getHostBridge } from '@agiworkforce/local-runtime-contract';
import { isAuthPath } from '@agiworkforce/types/product-routes';
import { AUTH_LOGIN_PATH } from '@/features/auth/authRoutes';
import { clerkSessionId } from '@/lib/clerk-session';
import type { RequestAuthority } from './request-authority';
import { endSession, sessionHasEnded } from './end-session';
import { nativeSessionFor } from './native-session-authority';
import { browserSupportsPasskeys } from '@/lib/identity/passkey-support';
import { noteLoggedOutByPerson, recordedAccountId } from '@shared/stores/kept-unsent-work';
import { notePageLoggedOut, pageAuthorId } from '@shared/stores/page-account';
import { noteSessionEndedWhileShown } from '@shared/stores/session-note';
import {
  noteLogOutBegins,
  noteLogOutGivenUp,
  noteSessionFoundOver,
} from '@shared/stores/session-over';

/**
 * The browser half of the identity port. Components take the session, the
 * current account and sign-out from here in this product's own shapes, so a
 * provider swap replaces this file rather than every component that asks who
 * is signed in.
 */
export type NativeIdentitySession = NonNullable<ReturnType<typeof useClerk>['session']>;

export interface IdentitySessionState {
  isLoaded: boolean;
  isSignedIn: boolean;
  userId: string | null;
  sessionId: string | null;
  getToken: () => Promise<string | null>;
}

export interface IdentityCurrentUser {
  id: string;
  email: string | null;
  emails: readonly string[];
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  username: string | null;
  imageUrl: string | null;
  hasPassword: boolean;
  publicMetadata: Readonly<Record<string, unknown>>;
}

export interface IdentityCurrentUserState {
  isLoaded: boolean;
  isSignedIn: boolean;
  user: IdentityCurrentUser | null;
}

export interface IdentitySignOutOptions {
  /**
   * Whether the person asked to be logged out. Their unsent words go with the account then, and the
   * page is covered until the next one is there. False for a page that clears a session which is over
   * already: that one ended by itself, so what was not sent is kept for its account.
   */
  byPerson: boolean;
  redirectUrl?: string;
  sessionId?: string;
  /** Goes to `redirectUrl` even when the session has already ended and the SDK would stay put. */
  redirectWithoutSession?: boolean;
}

export type IdentitySignOut = (options: IdentitySignOutOptions) => Promise<void>;

function optional(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

export function useSession(): IdentitySessionState {
  const { isLoaded, isSignedIn, userId, sessionId, getToken } = useAuth();
  const readToken = useCallback(async () => (await getToken()) ?? null, [getToken]);
  return {
    isLoaded,
    isSignedIn: isSignedIn === true,
    userId: userId ?? null,
    sessionId: sessionId ?? null,
    getToken: readToken,
  };
}

export function useProviderAuth() {
  return useAuth();
}

export function useProviderClerk() {
  return useClerk();
}

type NativeClerkSession = NonNullable<ReturnType<typeof useClerk>['session']>;

export function nativeClerkSession(authority: RequestAuthority): NativeClerkSession {
  return nativeSessionFor<NativeClerkSession>(authority.session);
}

export function useCurrentUser(): IdentityCurrentUserState {
  const { isLoaded, isSignedIn, user } = useUser();
  const mapped = useMemo<IdentityCurrentUser | null>(() => {
    if (!user) return null;
    return {
      id: user.id,
      email: optional(user.primaryEmailAddress?.emailAddress),
      emails: (user.emailAddresses ?? []).map((address) => address.emailAddress).filter(Boolean),
      firstName: optional(user.firstName),
      lastName: optional(user.lastName),
      fullName: optional(user.fullName),
      username: optional(user.username),
      imageUrl: optional(user.imageUrl),
      hasPassword: user.passwordEnabled === true,
      publicMetadata: (user.publicMetadata ?? {}) as Readonly<Record<string, unknown>>,
    };
  }, [user]);

  return { isLoaded, isSignedIn: isSignedIn === true, user: mapped };
}

/**
 * Where a sign-out lands.
 *
 * In a browser the caller's choice stands. The desktop shell holds the product
 * and the sign-in flow and hands the rest of the site to the browser, so a
 * hosted sign-out aimed at the marketing home would open a browser window and
 * leave the app sitting on the screen the user just signed out of. Every
 * destination that is not part of signing in becomes the sign-in route there.
 */
export function signedOutRedirectUrl(
  redirectUrl: string | undefined,
  hosted: boolean,
): string | undefined {
  if (!hosted) return redirectUrl;
  if (redirectUrl === undefined || !redirectUrl.startsWith('/')) return AUTH_LOGIN_PATH;
  return isAuthPath(redirectUrl) ? redirectUrl : AUTH_LOGIN_PATH;
}

/**
 * Ends the session and goes to `redirectUrl`. It rejects, with the person still signed in and the
 * page where it was, when the session could not be ended, so a caller has to say so. With no session
 * to end it stays put; a page that only waits to be sent on asks for `redirectWithoutSession`.
 */
export function useSignOut(): IdentitySignOut {
  const clerk = useClerk();
  return useCallback(
    async ({ byPerson, ...options }: IdentitySignOutOptions) => {
      const redirectUrl = signedOutRedirectUrl(options.redirectUrl, getHostBridge() !== null);
      const endingId = options.sessionId ?? clerkSessionId();
      if (byPerson) noteLogOutBegins(endingId);
      try {
        await endSession(clerk, {
          ...options,
          ...(redirectUrl === undefined ? {} : { redirectUrl }),
          releasesNotifications: options.sessionId === undefined,
          onEnded: () => {
            if (!byPerson) {
              noteSessionFoundOver(endingId);
              // This page can be passed on the way out, before the account store has seen the end.
              if (pageAuthorId() !== null) noteSessionEndedWhileShown();
              return;
            }
            noteLoggedOutByPerson(recordedAccountId(), endingId);
            notePageLoggedOut(redirectUrl);
          },
        });
      } finally {
        if (byPerson) noteLogOutGivenUp();
      }
    },
    [clerk],
  );
}

/** Asks the sign-in service whether a session is over, for a request to end it that got no answer. */
export function useSessionEndCheck(): (sessionId: string) => Promise<boolean> {
  const clerk = useClerk();
  return useCallback((sessionId) => sessionHasEnded(clerk, sessionId), [clerk]);
}

const REVERIFICATION_REQUIRED_CODE = 'session_reverification_required';

/** The sign-in service changed nothing: it first wants the person to confirm it is them. */
export class IdentityConfirmationRequiredError extends Error {
  constructor() {
    super('Confirm it is you, then try again.');
    this.name = 'IdentityConfirmationRequiredError';
  }
}

function wantsConfirmation(cause: unknown): boolean {
  const errors = (cause as { errors?: unknown } | null)?.errors;
  return (
    Array.isArray(errors) &&
    errors.some((error: { code?: unknown }) => error?.code === REVERIFICATION_REQUIRED_CODE)
  );
}

const PASSKEY_NOT_ADDED = 'No passkey was added.';
const NO_PASSKEY_ON_THIS_DEVICE = `This device cannot create a passkey. ${PASSKEY_NOT_ADDED}`;

/**
 * Why the browser made no passkey, by the SDK's code for it. The SDK sends the service a passkey only
 * once the browser has made one, so after any of these the account is as it was.
 */
const PASSKEY_NOT_CREATED: Readonly<Record<string, string>> = {
  passkey_not_supported: NO_PASSKEY_ON_THIS_DEVICE,
  passkey_pa_not_supported: NO_PASSKEY_ON_THIS_DEVICE,
  passkey_already_exists: `This device already has a passkey for this account. ${PASSKEY_NOT_ADDED}`,
  passkey_registration_cancelled: PASSKEY_NOT_ADDED,
  passkey_operation_aborted: PASSKEY_NOT_ADDED,
  passkey_registration_failed: PASSKEY_NOT_ADDED,
  passkey_invalid_rpID_or_domain: PASSKEY_NOT_ADDED,
};

function whyNoPasskeyWasCreated(cause: unknown): string | null {
  const code = (cause as { code?: unknown } | null)?.code;
  return typeof code === 'string' && Object.hasOwn(PASSKEY_NOT_CREATED, code)
    ? (PASSKEY_NOT_CREATED[code] ?? null)
    : null;
}

export interface IdentityPasskey {
  id: string;
  name: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
}

export const MAX_PASSKEY_NAME_CHARS = 50;

export interface IdentityPasskeyOperation {
  isCurrent: () => boolean;
  execute: (name?: string) => Promise<void>;
}

export interface IdentityPasskeyScope {
  authority: RequestAuthority;
  onDispatch: () => void;
  /**
   * Nothing was changed: the service first wants the person to confirm it is them, or the browser
   * made no passkey. It can be tried again.
   */
  onRefused?: () => void;
}

export interface IdentityPasskeysState {
  isCurrent: () => boolean;
  isLoaded: boolean;
  isSupported: boolean;
  passkeys: readonly IdentityPasskey[];
  capture: (
    kind: 'create' | 'rename' | 'remove',
    scope: IdentityPasskeyScope,
    passkeyId?: string,
  ) => IdentityPasskeyOperation;
}

export function usePasskeys(): IdentityPasskeysState {
  const { isLoaded: userLoaded, user } = useUser();
  const clerk = useClerk();
  const isLoaded = Boolean(
    userLoaded && clerk.loaded && user && clerk.user === user && clerk.session?.user === user,
  );
  const passkeys: IdentityPasskey[] = isLoaded
    ? (user?.passkeys ?? []).map((passkey) => ({
        id: passkey.id,
        name: optional(passkey.name),
        createdAt: passkey.createdAt,
        lastUsedAt: passkey.lastUsedAt,
      }))
    : [];
  const capture = useCallback<IdentityPasskeysState['capture']>(
    (kind, submitted, passkeyId) => {
      const { authority, onDispatch, onRefused } = submitted;
      authority.assertCurrent();
      const session = nativeClerkSession(authority);
      const capturedUser = session.user;
      if (
        !isLoaded ||
        !capturedUser ||
        capturedUser.id !== user?.id ||
        capturedUser.id !== authority.session.userId
      ) {
        throw new Error('The account changed. Open passkey settings again.');
      }
      const target =
        kind === 'create' ? null : capturedUser.passkeys.find((key) => key.id === passkeyId);
      if (kind !== 'create' && !target)
        throw new Error('That passkey is no longer on this account.');
      const assertCurrent = () => {
        if (
          session.user?.id !== capturedUser.id ||
          clerk.user?.id !== capturedUser.id ||
          capturedUser.id !== authority.session.userId
        )
          authority.retire();
        authority.assertCurrent();
      };
      let dispatched = false;
      let stop: (() => void) | undefined;
      const release = () => {
        stop?.();
        stop = undefined;
      };
      const observe = () => {
        if (
          !authority.isCurrent() ||
          session.user?.id !== capturedUser.id ||
          clerk.user?.id !== capturedUser.id ||
          (!dispatched &&
            target &&
            !capturedUser.passkeys.some((key) => key === target && key.id === passkeyId))
        )
          authority.retire();
      };
      authority.signal.addEventListener('abort', release, { once: true });
      stop = authority.session.subscribe?.(observe);
      if (authority.signal.aborted) release();
      return {
        isCurrent: () => {
          observe();
          return authority.isCurrent();
        },
        execute: async (name) => {
          assertCurrent();
          if (dispatched) throw new Error('This passkey operation has already started.');
          if (
            target &&
            !capturedUser.passkeys.some((key) => key === target && key.id === passkeyId)
          ) {
            throw new Error('That passkey is no longer on this account.');
          }
          const submittedName = name?.trim();
          if (
            kind === 'rename' &&
            (!submittedName || submittedName.length > MAX_PASSKEY_NAME_CHARS)
          ) {
            throw new Error(`Enter a passkey name of 1 to ${MAX_PASSKEY_NAME_CHARS} characters.`);
          }
          assertCurrent();
          dispatched = true;
          onDispatch();
          assertCurrent();
          try {
            if (kind === 'create') await capturedUser.createPasskey();
            else if (kind === 'rename' && target) await target.update({ name: submittedName! });
            else if (target) await target.delete();
            assertCurrent();
            const refreshed = await capturedUser.reload();
            assertCurrent();
            if (refreshed.id !== authority.session.userId) {
              authority.retire();
              throw new Error('The refreshed account could not be confirmed.');
            }
          } catch (cause) {
            assertCurrent();
            const notCreated = kind === 'create' ? whyNoPasskeyWasCreated(cause) : null;
            if (notCreated === null && !wantsConfirmation(cause)) throw cause;
            dispatched = false;
            onRefused?.();
            throw notCreated === null
              ? new IdentityConfirmationRequiredError()
              : new Error(notCreated);
          }
        },
      };
    },
    [clerk, isLoaded, user],
  );
  return {
    isCurrent: () =>
      Boolean(isLoaded && clerk.loaded && clerk.user === user && clerk.session?.user === user),
    isLoaded,
    isSupported: browserSupportsPasskeys(),
    passkeys,
    capture,
  };
}

export type IdentityVerificationLevel = 'first_factor' | 'second_factor';

export type IdentitySecondFactorMethod = 'authenticator' | 'backup_code';

export interface IdentityEmailCodeFactor {
  emailAddressId: string;
  destination: string | null;
}

export type IdentityReverificationStep =
  | { kind: 'complete' }
  | { kind: 'second_factor'; methods: readonly IdentitySecondFactorMethod[] }
  | {
      kind: 'first_factor';
      password: boolean;
      passkey: boolean;
      emailCode: IdentityEmailCodeFactor | null;
    }
  | { kind: 'unavailable' };

export interface IdentityReverification {
  /** What the sign-in service asks of this account: the second factor when it has one. */
  requiredLevel: () => IdentityVerificationLevel;
  start: (level: IdentityVerificationLevel) => Promise<IdentityReverificationStep>;
  sendEmailCode: (factor: IdentityEmailCodeFactor) => Promise<void>;
  verifyPassword: (password: string) => Promise<IdentityReverificationStep>;
  verifyEmailCode: (code: string) => Promise<IdentityReverificationStep>;
  verifyPasskey: () => Promise<IdentityReverificationStep>;
  verifySecondFactor: (
    method: IdentitySecondFactorMethod,
    code: string,
  ) => Promise<IdentityReverificationStep>;
  freshToken: () => Promise<string | null>;
}

const REVERIFICATION_SECOND_FACTORS: Readonly<Record<string, IdentitySecondFactorMethod>> = {
  totp: 'authenticator',
  backup_code: 'backup_code',
};

const SECOND_FACTOR_STRATEGIES: Readonly<
  Record<IdentitySecondFactorMethod, 'totp' | 'backup_code'>
> = {
  authenticator: 'totp',
  backup_code: 'backup_code',
};

function reverificationStep(verification: SessionVerificationResource): IdentityReverificationStep {
  if (verification.status === 'complete') return { kind: 'complete' };

  if (verification.status === 'needs_second_factor') {
    const methods = [
      ...new Set(
        (verification.supportedSecondFactors ?? [])
          .map((factor) => REVERIFICATION_SECOND_FACTORS[factor.strategy])
          .filter((method): method is IdentitySecondFactorMethod => method !== undefined),
      ),
    ];
    return methods.length > 0 ? { kind: 'second_factor', methods } : { kind: 'unavailable' };
  }

  const factors = verification.supportedFirstFactors ?? [];
  const email = factors.find((factor) => factor.strategy === 'email_code');
  const emailCode =
    email && 'emailAddressId' in email
      ? { emailAddressId: email.emailAddressId, destination: optional(email.safeIdentifier) }
      : null;
  const password = factors.some((factor) => factor.strategy === 'password');
  const passkey =
    factors.some((factor) => factor.strategy === 'passkey') && browserSupportsPasskeys();
  if (!password && !passkey && !emailCode) return { kind: 'unavailable' };
  return { kind: 'first_factor', password, passkey, emailCode };
}

export interface IdentityConnectedAccount {
  id: string;
  provider: string;
  email: string | null;
}

export interface IdentityConnectedAccountsState {
  isLoaded: boolean;
  accounts: readonly IdentityConnectedAccount[];
  isCurrent: () => boolean;
  capture: (
    selection:
      | { kind: 'connect'; provider: AuthProviderId; returnUrl: string }
      | { kind: 'disconnect'; accountId: string },
    scope: IdentityPasskeyScope,
  ) => IdentityPasskeyOperation;
}

const VERIFIED_STATUS = 'verified';

export const UNCONFIRMED_EMAIL_CONNECT_MESSAGE =
  'Confirm your email address before you connect another way to sign in.';

const CONNECT_STRATEGIES = {
  google: 'oauth_google',
  github: 'oauth_github',
  microsoft: 'oauth_microsoft',
  apple: 'oauth_apple',
} as const satisfies Readonly<Record<AuthProviderId, string>>;

export function useConnectedAccounts(): IdentityConnectedAccountsState {
  const { isLoaded: userLoaded, user } = useUser();
  const clerk = useClerk();
  const isCurrent = () =>
    Boolean(
      userLoaded && clerk.loaded && user && clerk.user === user && clerk.session?.user === user,
    );
  const isLoaded = isCurrent();
  // The service lists a connection from the moment it is started, and nobody can sign in with one
  // that was never finished. Connecting again starts a new one beside it.
  const accounts: IdentityConnectedAccount[] = (isLoaded ? (user?.externalAccounts ?? []) : [])
    .filter((account) => account.verification?.status === VERIFIED_STATUS)
    .map((account) => ({
      id: account.id,
      provider: account.provider,
      email: optional(account.emailAddress),
    }));
  const capture = useCallback<IdentityConnectedAccountsState['capture']>(
    (selection, { authority, onDispatch, onRefused }) => {
      authority.assertCurrent();
      const native = nativeClerkSession(authority);
      const capturedUser = native.user;
      if (
        !isLoaded ||
        !capturedUser ||
        capturedUser.id !== user?.id ||
        clerk.user?.id !== user.id ||
        capturedUser.id !== authority.session.userId
      ) {
        throw new Error('The account changed. Open sign-in settings again.');
      }
      const submitted = { ...selection };
      const targets =
        submitted.kind === 'disconnect'
          ? capturedUser.externalAccounts.filter((account) => account.id === submitted.accountId)
          : [];
      const target = targets[0] ?? null;
      if (submitted.kind === 'disconnect' && targets.length !== 1)
        throw new Error('That account is no longer uniquely connected.');
      let dispatched = false;
      const observe = () => {
        if (
          native.user?.id !== capturedUser.id ||
          clerk.user?.id !== capturedUser.id ||
          capturedUser.id !== authority.session.userId ||
          (!dispatched &&
            target &&
            submitted.kind === 'disconnect' &&
            (target.id !== submitted.accountId ||
              !capturedUser.externalAccounts.includes(target) ||
              capturedUser.externalAccounts.filter((account) => account.id === submitted.accountId)
                .length !== 1))
        )
          authority.retire();
        return authority.isCurrent();
      };
      const assertCurrent = () => {
        observe();
        authority.assertCurrent();
      };
      let stop: (() => void) | undefined;
      const release = () => {
        stop?.();
        stop = undefined;
      };
      authority.signal.addEventListener('abort', release, { once: true });
      stop = authority.session.subscribe?.(observe);
      if (authority.signal.aborted) release();
      return {
        isCurrent: observe,
        execute: async () => {
          assertCurrent();
          if (dispatched) throw new Error('This sign-in change has already started.');
          if (
            submitted.kind === 'connect' &&
            capturedUser.primaryEmailAddress?.verification?.status !== VERIFIED_STATUS
          ) {
            throw new Error(UNCONFIRMED_EMAIL_CONNECT_MESSAGE);
          }
          dispatched = true;
          onDispatch();
          assertCurrent();
          try {
            if (submitted.kind === 'connect') {
              const account = await capturedUser.createExternalAccount({
                strategy: CONNECT_STRATEGIES[submitted.provider],
                redirectUrl: submitted.returnUrl,
              });
              assertCurrent();
              const next = account.verification?.externalVerificationRedirectURL;
              if (!next) throw new Error('The sign-in provider did not start.');
              const destination = next.toString();
              assertCurrent();
              window.location.assign(destination);
            } else if (target) {
              await target.destroy();
              assertCurrent();
              const refreshed = await capturedUser.reload();
              assertCurrent();
              if (refreshed.id !== capturedUser.id)
                throw new Error('The refreshed account could not be confirmed.');
            }
          } catch (cause) {
            assertCurrent();
            if (!wantsConfirmation(cause)) throw cause;
            dispatched = false;
            onRefused?.();
            throw new IdentityConfirmationRequiredError();
          }
        },
      };
    },
    [clerk, isLoaded, user],
  );
  return { isLoaded, accounts, isCurrent, capture };
}

const EMAIL_CODE_STRATEGY = 'email_code';

export interface IdentityEmailConfirmation {
  isLoaded: boolean;
  email: string | null;
  sendCode: () => Promise<void>;
  confirm: (code: string) => Promise<void>;
  endOtherSessions: () => Promise<void>;
}

export function usePrimaryEmailConfirmation(): IdentityEmailConfirmation {
  const { isLoaded, user } = useUser();
  const { session } = useProviderSession();
  const userRef = useRef(user);
  userRef.current = user;
  const sessionIdRef = useRef(session?.id ?? null);
  sessionIdRef.current = session?.id ?? null;

  const primaryAddress = useCallback(() => {
    const address = userRef.current?.primaryEmailAddress;
    if (!address) throw new Error('This account has no email address to confirm.');
    return address;
  }, []);

  const sendCode = useCallback(async () => {
    await primaryAddress().prepareVerification({ strategy: EMAIL_CODE_STRATEGY });
  }, [primaryAddress]);

  const confirm = useCallback(
    async (code: string) => {
      await primaryAddress().attemptVerification({ code });
    },
    [primaryAddress],
  );

  const endOtherSessions = useCallback(async () => {
    const current = userRef.current;
    const currentSessionId = sessionIdRef.current;
    if (!current || !currentSessionId) {
      throw new Error('Sign in again to finish confirming your email address.');
    }
    const sessions = await current.getSessions();
    if (!sessions.some((candidate) => candidate.id === currentSessionId)) {
      throw new Error('The sessions on this account could not be read. Try again.');
    }
    await Promise.all(
      sessions
        .filter((candidate) => candidate.id !== currentSessionId)
        .map((candidate) => candidate.revoke()),
    );
  }, []);

  return {
    isLoaded,
    email: optional(user?.primaryEmailAddress?.emailAddress),
    sendCode,
    confirm,
    endOtherSessions,
  };
}

export function useSessionReverification(authority?: RequestAuthority): IdentityReverification {
  const { session } = useProviderSession();
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const activeSession = useCallback(() => {
    authority?.assertCurrent();
    const current = authority ? nativeClerkSession(authority) : sessionRef.current;
    if (!current) throw new Error('You are signed out. Sign in again to continue.');
    return current;
  }, [authority]);

  const checked = useCallback(
    async <T>(operation: () => Promise<T>): Promise<T> => {
      authority?.assertCurrent();
      const result = await operation();
      authority?.assertCurrent();
      return result;
    },
    [authority],
  );

  const requiredLevel = useCallback(
    (): IdentityVerificationLevel =>
      activeSession().user?.twoFactorEnabled ? 'second_factor' : 'first_factor',
    [activeSession],
  );

  const start = useCallback(
    async (level: IdentityVerificationLevel) =>
      reverificationStep(await activeSession().startVerification({ level })),
    [activeSession],
  );

  const sendEmailCode = useCallback(
    async ({ emailAddressId }: IdentityEmailCodeFactor) => {
      await activeSession().prepareFirstFactorVerification({
        strategy: 'email_code',
        emailAddressId,
      });
    },
    [activeSession],
  );

  const verifyPassword = useCallback(
    async (password: string) =>
      reverificationStep(
        await activeSession().attemptFirstFactorVerification({ strategy: 'password', password }),
      ),
    [activeSession],
  );

  const verifyEmailCode = useCallback(
    async (code: string) =>
      reverificationStep(
        await activeSession().attemptFirstFactorVerification({ strategy: 'email_code', code }),
      ),
    [activeSession],
  );

  const verifyPasskey = useCallback(
    async () => reverificationStep(await activeSession().verifyWithPasskey()),
    [activeSession],
  );

  const verifySecondFactor = useCallback(
    async (method: IdentitySecondFactorMethod, code: string) =>
      reverificationStep(
        await activeSession().attemptSecondFactorVerification({
          strategy: SECOND_FACTOR_STRATEGIES[method],
          code,
        }),
      ),
    [activeSession],
  );

  const freshToken = useCallback(
    async () => (await activeSession().getToken({ skipCache: true })) ?? null,
    [activeSession],
  );

  return useMemo(
    () => ({
      requiredLevel,
      start: (level: IdentityVerificationLevel) => checked(() => start(level)),
      sendEmailCode: (factor: IdentityEmailCodeFactor) => checked(() => sendEmailCode(factor)),
      verifyPassword: (password: string) => checked(() => verifyPassword(password)),
      verifyEmailCode: (code: string) => checked(() => verifyEmailCode(code)),
      verifyPasskey: () => checked(verifyPasskey),
      verifySecondFactor: (method: IdentitySecondFactorMethod, code: string) =>
        checked(() => verifySecondFactor(method, code)),
      freshToken: () => checked(freshToken),
    }),
    [
      checked,
      requiredLevel,
      start,
      sendEmailCode,
      verifyPassword,
      verifyEmailCode,
      verifyPasskey,
      verifySecondFactor,
      freshToken,
    ],
  );
}

export interface EmailAddressVerificationScope {
  readonly authority: RequestAuthority;
  readonly emailAddress: string;
  readonly onDispatch?: () => void;
}

export interface IdentityEmailAddressVerification {
  sendCode: (emailAddressId: string, scope: EmailAddressVerificationScope) => Promise<void>;
  verifyCode: (
    emailAddressId: string,
    code: string,
    scope: EmailAddressVerificationScope,
  ) => Promise<void>;
  requireVerified: (emailAddressId: string, scope: EmailAddressVerificationScope) => Promise<void>;
  refresh: (authority: RequestAuthority) => Promise<void>;
}

export function useEmailAddressVerification(): IdentityEmailAddressVerification {
  return useMemo<IdentityEmailAddressVerification>(() => {
    type NativeUser = NonNullable<NativeClerkSession['user']>;
    const owned = async <T>(
      authority: RequestAuthority,
      work: (user: NativeUser, assertCurrent: () => void) => Promise<T>,
    ): Promise<T> => {
      authority.assertCurrent();
      const session = nativeClerkSession(authority);
      const user = session.user;
      if (!user || user.id !== authority.session.userId) {
        authority.retire();
        authority.assertCurrent();
        throw new Error('You are signed out. Sign in again to continue.');
      }
      const observe = () => {
        if (
          !authority.isCurrent() ||
          session.user?.id !== user.id ||
          user.id !== authority.session.userId
        ) {
          authority.retire();
        }
      };
      const assertCurrent = () => {
        observe();
        authority.assertCurrent();
      };
      let stop: (() => void) | undefined;
      const release = () => {
        stop?.();
        stop = undefined;
      };
      authority.signal.addEventListener('abort', release, { once: true });
      stop = authority.session.subscribe?.(observe);
      if (authority.signal.aborted) release();
      try {
        assertCurrent();
        const result = await work(user, assertCurrent);
        assertCurrent();
        return result;
      } finally {
        release();
        authority.signal.removeEventListener('abort', release);
      }
    };
    const matches = (
      address: { id: string; emailAddress: string } | null | undefined,
      emailAddressId: string,
      scope: EmailAddressVerificationScope,
    ) =>
      address?.id === emailAddressId &&
      address.emailAddress.trim().toLowerCase() === scope.emailAddress.trim().toLowerCase();
    const pendingAddress = async (
      user: NativeUser,
      assertCurrent: () => void,
      emailAddressId: string,
      scope: EmailAddressVerificationScope,
    ) => {
      assertCurrent();
      const reloaded = await user.reload();
      assertCurrent();
      if (reloaded.id !== scope.authority.session.userId)
        throw new Error('The account changed. Start again.');
      const address = reloaded.emailAddresses.find((candidate) => candidate.id === emailAddressId);
      if (!address || !matches(address, emailAddressId, scope)) {
        throw new Error('That address is no longer on your account. Start again.');
      }
      return address;
    };
    return {
      sendCode: (emailAddressId, submitted) => {
        const scope = { ...submitted };
        return owned(scope.authority, async (user, assertCurrent) => {
          const address = await pendingAddress(user, assertCurrent, emailAddressId, scope);
          assertCurrent();
          scope.onDispatch?.();
          assertCurrent();
          const prepared = await address.prepareVerification({ strategy: 'email_code' });
          assertCurrent();
          if (!matches(prepared, emailAddressId, scope))
            throw new Error('The code delivery could not be confirmed.');
        });
      },
      verifyCode: (emailAddressId, code, submitted) => {
        const scope = { ...submitted };
        return owned(scope.authority, async (user, assertCurrent) => {
          const address = await pendingAddress(user, assertCurrent, emailAddressId, scope);
          assertCurrent();
          scope.onDispatch?.();
          assertCurrent();
          const verified = await address.attemptVerification({ code });
          assertCurrent();
          if (
            !matches(verified, emailAddressId, scope) ||
            verified.verification?.status !== 'verified'
          ) {
            throw new Error('The email address verification could not be confirmed.');
          }
        });
      },
      requireVerified: (emailAddressId, submitted) => {
        const scope = { ...submitted };
        return owned(scope.authority, async (user, assertCurrent) => {
          const address = await pendingAddress(user, assertCurrent, emailAddressId, scope);
          if (address.verification?.status !== 'verified')
            throw new Error(
              'That email address is not currently verified. Close this dialog and start again.',
            );
        });
      },
      refresh: (authority) =>
        owned(authority, async (user, assertCurrent) => {
          const reloaded = await user.reload();
          assertCurrent();
          if (reloaded.id !== authority.session.userId)
            throw new Error('The account changed. Start again.');
        }),
    };
  }, []);
}
