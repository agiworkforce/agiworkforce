import { createClerkClient } from '@clerk/backend';
import { isClerkAPIResponseError } from '@clerk/backend/errors';
import { IdentityRequestRejectedError } from '../types';
import type {
  IdentityProvider,
  IdentitySession,
  IdentitySessionActivity,
  IdentitySessionPage,
  ListUserSessionsOptions,
} from '../types';

type ClerkClient = ReturnType<typeof createClerkClient>;
type ClerkSession = Awaited<ReturnType<ClerkClient['sessions']['getSession']>>;

export type IdentitySessionManager = Pick<
  IdentityProvider,
  'listUserSessions' | 'getSession' | 'revokeSession'
>;

const NOT_FOUND_STATUS = 404;
const RESOURCE_NOT_FOUND_CODE = 'resource_not_found';

/**
 * Clerk names a missing user or session with the typed code `resource_not_found`
 * on a 404. Only that pair is absence: a 400, a 5xx, a misconfigured client or a
 * message that happens to say "not found" leaves the resource's state unknown,
 * so it is rethrown untouched for the caller to treat as a failure.
 */
export function rejectingAbsence(error: unknown): unknown {
  if (!isClerkAPIResponseError(error) || error.status !== NOT_FOUND_STATUS) return error;
  const first = error.errors[0];
  if (first?.code !== RESOURCE_NOT_FOUND_CODE) return error;
  return new IdentityRequestRejectedError(
    first.longMessage ?? first.message ?? error.message,
    first.code,
    true,
  );
}

function optional(value: string | null | undefined): string | null {
  return value?.trim() || null;
}

function toActivity(activity: ClerkSession['latestActivity']): IdentitySessionActivity | null {
  if (!activity) return null;
  return {
    ipAddress: optional(activity.ipAddress),
    city: optional(activity.city),
    country: optional(activity.country),
    browserName: optional(activity.browserName),
    browserVersion: optional(activity.browserVersion),
    deviceType: optional(activity.deviceType),
    isMobile: activity.isMobile,
  };
}

function toSession(session: ClerkSession): IdentitySession {
  return {
    id: session.id,
    userId: session.userId,
    status: session.status,
    createdAt: session.createdAt,
    lastActiveAt: session.lastActiveAt,
    expireAt: session.expireAt,
    latestActivity: toActivity(session.latestActivity),
  };
}

export class ClerkSessionManager implements IdentitySessionManager {
  constructor(private readonly client: () => Promise<Pick<ClerkClient, 'sessions'>>) {}

  async listUserSessions(
    userId: string,
    options: ListUserSessionsOptions = {},
  ): Promise<IdentitySessionPage> {
    const response = await (
      await this.client()
    ).sessions.getSessionList({
      userId,
      ...(options.status ? { status: options.status } : {}),
      ...(options.limit === undefined ? {} : { limit: options.limit }),
      ...(options.offset === undefined ? {} : { offset: options.offset }),
    });
    return { sessions: response.data.map(toSession), totalCount: response.totalCount };
  }

  async getSession(sessionId: string): Promise<IdentitySession | null> {
    try {
      return toSession(await (await this.client()).sessions.getSession(sessionId));
    } catch (error) {
      throw rejectingAbsence(error);
    }
  }

  async revokeSession(sessionId: string): Promise<void> {
    try {
      await (await this.client()).sessions.revokeSession(sessionId);
    } catch (error) {
      throw rejectingAbsence(error);
    }
  }
}

export function createClerkSessionManager(secretKey: string): IdentitySessionManager {
  let client: ClerkClient | undefined;
  return new ClerkSessionManager(async () => {
    client ??= createClerkClient({ secretKey });
    return client;
  });
}
