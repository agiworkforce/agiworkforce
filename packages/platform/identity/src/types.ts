export const IDENTITY_PROVIDERS = ['clerk'] as const;

export type IdentityProviderName = (typeof IDENTITY_PROVIDERS)[number];

export class IdentityConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IdentityConfigError';
    Object.setPrototypeOf(this, IdentityConfigError.prototype);
  }
}

export class IdentityRequestRejectedError extends Error {
  constructor(
    message: string,
    readonly code: string | null,
    /**
     * The adapter's own finding that the provider holds no such user or session,
     * taken from the provider's typed error code. A caller treats a missing
     * resource as already gone only through this flag, never from an HTTP status
     * or the message text, which also appear on unrelated failures.
     */
    readonly absent: boolean = false,
  ) {
    super(message);
    this.name = 'IdentityRequestRejectedError';
    Object.setPrototypeOf(this, IdentityRequestRejectedError.prototype);
  }
}

export function isIdentityRequestRejected(error: unknown): error is IdentityRequestRejectedError {
  return error instanceof IdentityRequestRejectedError;
}

export interface IdentityFactorAge {
  firstFactorMinutes: number | null;
  secondFactorMinutes: number | null;
}

export interface IdentityClaims {
  subject: string;
  sessionId: string | null;
  organizationId: string | null;
  organizationRole: string | null;
  email: string | null;
  factorAge?: IdentityFactorAge | null;
  raw: Readonly<Record<string, unknown>>;
}

export interface VerifySessionTokenOptions {
  /**
   * Required. A provider that skips the authorized-party check accepts a token
   * minted for another origin on the same instance, so the port refuses to
   * verify without one rather than leaving the decision to each caller.
   */
  authorizedParties: readonly string[];
  /**
   * A native app mints its tokens with no origin, so they carry no authorized
   * party and the default check refuses them. Opting in admits such a token
   * and still refuses one whose authorized party is present and off the
   * allowlist. Nothing then ties the token to a client, so opt in only where
   * the caller binds it another way, and never for a caller that cannot.
   */
  admitMissingAuthorizedParty?: boolean;
}

export interface IdentityRequestAuth {
  subject: string | null;
  sessionId: string | null;
  organizationId: string | null;
  organizationRole: string | null;
  isSignedIn: boolean;
  factorAge?: IdentityFactorAge | null;
  getToken: () => Promise<string | null>;
}

export type IdentityEmailVerification = 'verified' | 'unverified' | 'unknown';

export interface IdentityEnterpriseAccount {
  connectionId: string | null;
  emailAddress: string;
  active: boolean;
}

export interface IdentityEmailAddress {
  id: string;
  emailAddress: string;
  verified: boolean;
}

/** A sign-in through another provider, such as Google. `id` is the one `removeLinkedAccount` takes. */
export interface IdentityLinkedAccount {
  id: string;
  emailAddress: string | null;
  /** False for a connection that was started and never finished: nobody can sign in with it. */
  verified: boolean;
}

export interface IdentitySecondFactorRegistration {
  totpSecret?: string;
  backupCodes?: readonly string[];
}

export interface IdentityUser {
  id: string;
  primaryEmail: string | null;
  primaryEmailVerification: IdentityEmailVerification;
  primaryEmailAddressId: string | null;
  emails: readonly string[];
  emailAddresses: readonly IdentityEmailAddress[];
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  username: string | null;
  imageUrl: string | null;
  publicMetadata: Readonly<Record<string, unknown>>;
  privateMetadata: Readonly<Record<string, unknown>>;
  banned: boolean;
  locked: boolean;
  passwordEnabled: boolean;
  twoFactorEnabled: boolean;
  totpEnabled: boolean;
  backupCodesEnabled: boolean;
  createdAt: number | null;
  lastSignInAt: number | null;
  enterpriseAccounts: readonly IdentityEnterpriseAccount[];
  linkedAccounts: readonly IdentityLinkedAccount[];
  /** Epoch milliseconds. Null when the account has no password or the provider does not say. */
  passwordUpdatedAt: number | null;
}

export interface IdentitySessionActivity {
  ipAddress: string | null;
  city: string | null;
  country: string | null;
  browserName: string | null;
  browserVersion: string | null;
  deviceType: string | null;
  isMobile: boolean | null;
}

export interface IdentitySession {
  id: string;
  userId: string;
  status: string;
  createdAt: number | null;
  lastActiveAt: number | null;
  expireAt: number | null;
  latestActivity: IdentitySessionActivity | null;
}

export interface ListUserSessionsOptions {
  status?: 'active';
  limit?: number;
  offset?: number;
}

export interface IdentitySessionPage {
  sessions: readonly IdentitySession[];
  totalCount: number;
}

export interface IdentityMembership {
  organizationId: string;
  organizationName: string | null;
  role: string;
}

export interface IdentityCookie {
  name: string;
  value: string;
}

export interface IdentityCspOrigins {
  script: readonly string[];
  connect: readonly string[];
}

export interface IdentitySignInRoute {
  path: string;
  redirectParam: string;
}

export interface SessionMiddlewareOptions {
  authorizedParties: readonly string[];
}

export type SessionMiddlewareResult = Response | undefined;

export type SessionMiddlewareHandler<Request> = (
  request: Request,
) => SessionMiddlewareResult | Promise<SessionMiddlewareResult>;

/**
 * The provider's request-lifecycle entry point, shaped so the port never names
 * the host framework's request type. The host supplies it, which keeps this
 * package free of a framework dependency that would otherwise resolve to a
 * second copy of that framework's types.
 */
export type IdentitySessionMiddleware<Request> = (
  request: Request,
  event: unknown,
) => SessionMiddlewareResult | Promise<SessionMiddlewareResult>;

/**
 * The request-lifecycle pieces a provider owns before any route runs: which
 * paths its session machinery must see, what a signed-out visitor is sent to,
 * which origins its scripts and network calls need in the page policy, and
 * which cookie proves a browser session exists.
 */
export interface IdentityMiddlewareSupport<Request = unknown> {
  createRouteMatcher(patterns: readonly string[]): (request: Request) => boolean;
  withSession(
    handler: SessionMiddlewareHandler<Request>,
    options: SessionMiddlewareOptions,
  ): IdentitySessionMiddleware<Request>;
  contentSecurityPolicyOrigins(): IdentityCspOrigins;
  signInRoute(): IdentitySignInRoute;
  hasBrowserSessionCookie(cookies: readonly IdentityCookie[]): boolean;
}

/**
 * Everything this product asks of an identity provider. A second provider is a
 * second implementation of this interface plus an entry in the composition
 * root; no route, guard or page changes.
 */
export interface IdentityProvider<Request = unknown> {
  readonly name: string;
  /** Whether this deployment holds the credentials the provider needs to verify a token at all. */
  canVerifySessionTokens(): boolean;
  checkReachable(): Promise<void>;
  authorizedParties(): readonly string[];
  verifySessionToken(
    token: string,
    options: VerifySessionTokenOptions,
  ): Promise<IdentityClaims | null>;
  currentRequestAuth(): Promise<IdentityRequestAuth>;
  getUser(userId: string): Promise<IdentityUser | null>;
  /**
   * Rejects with an `IdentityRequestRejectedError` whose `absent` is true when the
   * provider holds no such user; every other rejection leaves the user's state unknown.
   */
  deleteUser(userId: string): Promise<void>;
  setUserSuspended(userId: string, suspended: boolean): Promise<void>;
  listUserSessions(userId: string, options?: ListUserSessionsOptions): Promise<IdentitySessionPage>;
  /**
   * Rejects with `absent` set, as `deleteUser` does, when the provider holds no such session:
   * that session has ended. Every other rejection leaves its state unknown.
   */
  getSession(sessionId: string): Promise<IdentitySession | null>;
  /** Rejects with `absent` set, as `deleteUser` does, when the provider holds no such session. */
  revokeSession(sessionId: string): Promise<void>;
  createSignInToken(userId: string, expiresInSeconds: number): Promise<string>;
  listOrganizationMemberships(userId: string): Promise<readonly IdentityMembership[]>;
  registerSecondFactor(
    userId: string,
    registration: IdentitySecondFactorRegistration,
  ): Promise<void>;
  removeSecondFactor(userId: string): Promise<void>;
  verifyPassword(userId: string, password: string): Promise<boolean>;
  setPassword(userId: string, password: string): Promise<void>;
  addEmailAddress(userId: string, emailAddress: string): Promise<IdentityEmailAddress>;
  setPrimaryEmailAddress(userId: string, emailAddressId: string): Promise<void>;
  removeEmailAddress(emailAddressId: string): Promise<void>;
  removeLinkedAccount(userId: string, linkedAccountId: string): Promise<void>;
  readonly middleware: IdentityMiddlewareSupport<Request>;
}
