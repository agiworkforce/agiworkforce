import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { IdentityProvider } from '@agiworkforce/identity';

import { assertActiveSessionPage } from '@/lib/server/active-session-page';
import { isAlreadyGone } from '@/lib/server/session-revocation';
import { SESSION_STATUS_ACTIVE } from '@/lib/server/session-status';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { handOverSharedAgents } from '@/lib/server/shared-content-handover';
import { readRecordedActiveWorkspaceId } from '@/lib/services/active-workspace-service';
import { unshareConnector } from '@/lib/services/org-shared-connector-service';
import { evictOrgSharedConnectorCaches } from '@/lib/connectors/org-shared-catalog-cache';
import {
  revokeMobileIntentTokens,
  revokeOrganizationMobileIntentTokens,
} from '@/lib/server/mobile-intent-tokens';
import { revokeWorkspaceDeviceRefreshFamilies } from '@/lib/server/refresh-token-family';
import { clearWorkspaceMemorySwitches } from '@/lib/services/workspace-memory-switch-clears';

/**
 * Cuts off a member's live access when they leave a workspace.
 *
 * Removing the `organization_members` row stops the next request from
 * resolving that workspace. It does NOT stop the requests already in flight
 * from a signed-in browser, a paired desktop, a mobile app, or a developer key
 *, those hold credentials that outlive the membership row, and the gap between
 * "removed at the IdP" and "actually cut off" is the offboarding hole a security
 * review is looking for.
 *
 * WHAT THIS IS NOT: a way to lock someone out of the product. A member removed
 * from one workspace keeps their personal account, and their sessions are
 * revoked rather than their identity deleted, they sign in again and land in
 * personal scope with no access to what the workspace owns. Deleting the account
 * would be a different, far more destructive act, and is not what an
 * administrator asked for when they removed a member.
 *
 * NOR is it a way to reach outside the workspace that asked for it. Every step
 * is scoped to credentials this workspace issued, because the authorization
 * proved before the call is admin of THIS organization and nothing more. What
 * actually cuts the member off is the membership row: every route resolves the
 * active workspace by joining `organization_members`, so once that row is gone
 * and the cached selection is dropped, no credential of theirs can name this
 * workspace again. These revocations exist to kill what the workspace itself
 * minted, not to disable an account an admin has no authority over.
 */

export interface DeprovisionResult {
  userId: string;
  organizationId: string;
  sessionsRevoked: number;
  sessionsFailed: number;
  deviceTokensRevoked: number;
  apiKeysRevoked: number;
  /** Connectors of theirs the workspace was still invoking, now unshared. */
  sharedConnectorsUnshared: number;
  /** Non-fatal problems. Deprovision reports what it could not reach. */
  errors: string[];
}

/** Bounded so one leaver with many sessions cannot stall the removal request. */
const REVOKE_BATCH = 10;
const MAX_SESSION_PAGES = 10;
const SESSION_PAGE_SIZE = 50;

type SessionRevoker = Pick<IdentityProvider, 'listUserSessions' | 'revokeSession'>;

async function revokeProviderSessions(
  identity: SessionRevoker,
  userId: string,
): Promise<{ revoked: number; failed: number; errors: string[] }> {
  const ids: string[] = [];
  const errors: string[] = [];
  let listingExhausted = false;

  try {
    for (let page = 0; page < MAX_SESSION_PAGES; page++) {
      const response = await identity.listUserSessions(userId, {
        status: SESSION_STATUS_ACTIVE,
        limit: SESSION_PAGE_SIZE,
        offset: page * SESSION_PAGE_SIZE,
      });
      assertActiveSessionPage(response.sessions, userId);
      ids.push(...response.sessions.map((session) => session.id));
      if (response.sessions.length < SESSION_PAGE_SIZE) {
        listingExhausted = true;
        break;
      }
    }
  } catch (error) {
    // Listing failed, so we cannot know what to revoke. Say so rather than
    // reporting zero sessions as if the user had none.
    errors.push(
      `Could not list sessions, so none were revoked: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return { revoked: 0, failed: 0, errors };
  }

  if (!listingExhausted) {
    errors.push('Session listing reached its limit; additional sessions may still be live.');
  }

  let revoked = 0;
  let failed = 0;

  for (let index = 0; index < ids.length; index += REVOKE_BATCH) {
    const batch = ids.slice(index, index + REVOKE_BATCH);
    const results = await Promise.allSettled(batch.map((id) => identity.revokeSession(id)));
    for (const result of results) {
      if (result.status === 'fulfilled') revoked += 1;
      else if (!isAlreadyGone(result.reason)) failed += 1;
    }
  }

  if (failed > 0) errors.push(`${failed} session(s) could not be revoked and may still be live.`);
  return { revoked, failed, errors };
}

async function belongsToAnotherOrganization(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string,
): Promise<boolean> {
  const rows = await db.query<{ organization_id: string }>(
    `select organization_id from public.organization_members
      where user_id = $1 and organization_id <> $2
      limit 1`,
    [userId, organizationId],
  );
  return rows.length > 0;
}

/**
 * Whether the member's browser sessions were operating in this workspace.
 *
 * A provider session carries no workspace of its own, so revoking on a removal
 * from one organization would sign the member out of their personal account and
 * every other tenant they belong to. The recorded selection is the one signal
 * that says those sessions were in THIS workspace; a member whose selection is
 * elsewhere is cut off by the membership delete alone. A read that fails
 * revokes, because the workspace's own cut-off is the side to fail on.
 */
async function sessionsBelongToWorkspace(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string,
  errors: string[],
): Promise<boolean> {
  try {
    return (await readRecordedActiveWorkspaceId(db, userId)) === organizationId;
  } catch (error) {
    errors.push(
      `Sessions were revoked without confirming the member's active workspace: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return true;
  }
}

/**
 * Revokes every credential this workspace issued to a departing member.
 *
 * Each step is independent and a failure in one does not abandon the rest: a
 * provider outage must not leave the member's developer keys live as well. What
 * could not be reached is returned so the caller can record it, because a
 * deprovision that silently half-succeeded is worse than one that failed
 * loudly.
 *
 * Device tokens and API keys are revoked for the (user, organization) pair, not
 * for the user. Both tables record the workspace the credential was issued in
 * (`api_keys` since 0073, `device_refresh_tokens` since 0187) and a NULL there
 * means personal scope, which no workspace admin may touch. The counts below
 * therefore report what this workspace revoked, not what the member still
 * holds.
 */
export async function deprovisionMember(
  db: DatabaseAdapter,
  identity: SessionRevoker,
  input: { userId: string; organizationId: string },
): Promise<DeprovisionResult> {
  const { userId, organizationId } = input;
  const errors: string[] = [];

  const sessionsEnd = await sessionsBelongToWorkspace(db, userId, organizationId, errors);
  const sessions = sessionsEnd
    ? await revokeProviderSessions(identity, userId)
    : { revoked: 0, failed: 0, errors: [] };
  errors.push(...sessions.errors);

  let deviceTokensRevoked = 0;
  try {
    deviceTokensRevoked = await revokeWorkspaceDeviceRefreshFamilies(db, {
      userId,
      organizationId,
    });
  } catch (error) {
    errors.push(
      `Device tokens were not revoked: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  try {
    if (sessionsEnd && !(await belongsToAnotherOrganization(db, userId, organizationId))) {
      await revokeMobileIntentTokens(db, userId, null);
    } else {
      await revokeOrganizationMobileIntentTokens(db, userId, organizationId);
    }
  } catch (error) {
    errors.push(
      `Ask from Siri tokens were not revoked: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  // The member's own memory switches for this workspace go with the membership, so
  // a member added again starts with memory off rather than resuming consent given
  // here before they left. The memory read already closes the workspace for someone
  // who is not an active member; this removes the record behind it.
  // On the service handle (the clears module owns it), never `db`: this runs on an
  // administrator's own handle for a directory revocation, and row-level security hides
  // another member's settings row from it.
  try {
    await clearWorkspaceMemorySwitches(userId, organizationId);
  } catch (error) {
    errors.push(
      `Memory switches for this workspace were not cleared: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  let apiKeysRevoked = 0;
  try {
    const rows = await db.query<{ id: string }>(
      `update public.api_keys
          set revoked_at = now()
        where user_id = $1 and organization_id = $2 and revoked_at is null
        returning id`,
      [userId, organizationId],
    );
    apiKeysRevoked = rows.length;
  } catch (error) {
    errors.push(
      `API keys were not revoked: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  // A connector the leaver shared into this workspace is the one credential the
  // steps above cannot reach: the bearer token lives encrypted on the leaver's
  // own `user_custom_connectors` row, and every member of the organization
  // invokes it through the share row. Revoking sessions and keys does nothing
  // to it, the org keeps calling the tool with the departed member's token
  // until someone notices. Unlike `organization_project_access`, the share row
  // has no FK to `organization_members`, so dropping the membership does not
  // cascade it away either.
  //
  // Scoped to (this organization, connectors this member OWNS): shares they
  // hold in other workspaces they are still a member of stay live, and another
  // member's connector stays shared even if it reached this org through them.
  // Unsharing is the whole remedy, the token itself is personal property that
  // survives the offboarding exactly as their account does, and after the row
  // is gone every execution path re-reads the share row and fails closed.
  let sharedConnectorsUnshared = 0;
  try {
    const shares = await db.query<{ connector_row_id: string }>(
      `select s.connector_row_id
         from public.organization_shared_connectors s
         join public.user_custom_connectors c on c.id = s.connector_row_id
        where s.organization_id = $1
          and c.user_id = $2`,
      [organizationId, userId],
    );
    for (const share of shares) {
      const removed = await unshareConnector(db, organizationId, share.connector_row_id);
      if (!removed) continue;
      sharedConnectorsUnshared += 1;
      // Same follow-up the interactive unshare does: a warm instance would keep
      // advertising the leaver's tools from its cached catalog until the TTL.
      await evictOrgSharedConnectorCaches(organizationId, share.connector_row_id);
    }
  } catch (error) {
    errors.push(
      `Connectors shared with the workspace were not unshared: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  // An agent the leaver shared here is what their colleagues work in, and row-level
  // security puts it out of the leaver's reach with the membership, so it needs a new
  // owner. On the service handle for the reason the memory switches are.
  if (!(await handOverSharedAgents(getNeonDb(), userId, organizationId))) {
    errors.push('Agents shared with the workspace were not all moved to its owner.');
  }

  const result: DeprovisionResult = {
    userId,
    organizationId,
    sessionsRevoked: sessions.revoked,
    sessionsFailed: sessions.failed,
    deviceTokensRevoked,
    apiKeysRevoked,
    sharedConnectorsUnshared,
    errors,
  };

  if (errors.length > 0) {
    logger.error({ ...result }, '[deprovision] member deprovisioned with unreached credentials');
  } else {
    logger.info({ ...result }, '[deprovision] member credentials revoked');
  }

  return result;
}
