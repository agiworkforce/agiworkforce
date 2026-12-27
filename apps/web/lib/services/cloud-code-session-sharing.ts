import 'server-only';

import { randomBytes } from 'node:crypto';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  CLOUD_CODE_SHARE_TOKEN_PATTERN,
  cloudCodeRepositoryLabel,
  cloudCodeShareVisibilityFor,
  type CloudCodeSession,
  type CloudCodeShareVisibility,
  type CloudCodeSharedSession,
  type CloudCodeSharedVisibility,
} from '@agiworkforce/types';
import { assertTenantNotLockedDown } from '@/lib/feature-flags/tenant-lockdown';
import { linkedOwnerReadRefusal } from '@/lib/github-write-access';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  CloudCodeNotFoundError,
  CloudCodeValidationError,
  getCloudCodeSession,
  listCloudCodeTerminalEntries,
  mapCloudCodeSession,
  readCloudCodeAgentTurnWindow,
  validateCloudCodeSessionId,
  type CloudCodeOwner,
} from './cloud-code-session-service';
import { shareOwnerMayServe } from './share-owner-eligibility';

const SHARE_TOKEN_BYTES = 18;
const SHARE_PERMISSION = 'content.share';
const MAX_OWNER_NAME_LENGTH = 120;
/**
 * An installation has one link, usually the sharer's. A viewer who connects GitHub is refused, or
 * takes the link away from the sharer, so this must not advise it.
 */
const VIEWER_NOT_LINKED =
  'AGI can check access to it only for the person who connected GitHub for it, so it cannot open this session for you. Ask the person who shared it to send you the branch or pull request.';

export class CloudCodeSharingForbiddenError extends Error {
  constructor() {
    super('Your role in this workspace does not allow sharing with the team.');
    this.name = 'CloudCodeSharingForbiddenError';
  }
}

export class CloudCodeSharedRepositoryError extends Error {
  constructor(
    readonly repository: string,
    refusal: string,
  ) {
    super(`This session works on ${repository}. ${refusal}`);
    this.name = 'CloudCodeSharedRepositoryError';
  }
}

interface SharedGrantRow extends Record<string, unknown> {
  session_id: string;
  owner_user_id: string;
  organization_id: string | null;
  share_visibility: CloudCodeSharedVisibility;
}

async function mayShareWithTeam(db: DatabaseAdapter, organizationId: string): Promise<boolean> {
  const [row] = await db.query<{ allowed: boolean }>(
    'select public.app_has_org_permission($1, $2) as allowed',
    [organizationId, SHARE_PERMISSION],
  );
  return row?.allowed === true;
}

export async function setCloudCodeSessionSharing(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  visibility: CloudCodeShareVisibility,
): Promise<CloudCodeSession> {
  validateCloudCodeSessionId(sessionId);
  await getCloudCodeSession(db, owner, sessionId);
  if (
    visibility !== 'private' &&
    visibility !== cloudCodeShareVisibilityFor(owner.organizationId)
  ) {
    throw new CloudCodeValidationError(
      owner.organizationId === null
        ? 'A personal session is shared by public link.'
        : 'A workspace session is shared with its team.',
    );
  }
  if (
    visibility === 'team' &&
    owner.organizationId !== null &&
    !(await mayShareWithTeam(db, owner.organizationId))
  ) {
    throw new CloudCodeSharingForbiddenError();
  }

  const rows = await db.query<Parameters<typeof mapCloudCodeSession>[0]>(
    `update cloud_code_sessions
        set share_visibility = $4,
            share_token = case when $4 = 'private' then null else coalesce(share_token, $5) end
      where id = $1 and user_id = $2 and organization_id is not distinct from $3
      returning *`,
    [
      sessionId,
      owner.userId,
      owner.organizationId,
      visibility,
      randomBytes(SHARE_TOKEN_BYTES).toString('base64url'),
    ],
  );
  const row = rows[0];
  if (!row) throw new CloudCodeNotFoundError();
  return mapCloudCodeSession(row);
}

async function readOwnerName(db: DatabaseAdapter, ownerUserId: string): Promise<string | null> {
  const [row] = await db.query<{ display_name: string | null }>(
    'select display_name from profiles where id = $1 limit 1',
    [ownerUserId],
  );
  const name = row?.display_name?.trim() ?? '';
  return name === '' ? null : name.slice(0, MAX_OWNER_NAME_LENGTH);
}

export async function openSharedCloudCodeSession(
  viewerDb: DatabaseAdapter,
  viewerId: string,
  token: string,
): Promise<CloudCodeSharedSession | null> {
  if (!CLOUD_CODE_SHARE_TOKEN_PATTERN.test(token)) return null;
  const [grant] = await viewerDb.query<SharedGrantRow>(
    `select session_id, owner_user_id, organization_id, share_visibility
       from public.app_shared_cloud_code_session($1)`,
    [token],
  );
  if (!grant || !(await shareOwnerMayServe(grant.owner_user_id))) return null;
  await assertTenantNotLockedDown(grant.organization_id);

  const ownerDb = getNeonDb();
  const owner: CloudCodeOwner = {
    userId: grant.owner_user_id,
    organizationId: grant.organization_id,
  };
  const session = await getCloudCodeSession(ownerDb, owner, grant.session_id);
  if (
    grant.share_visibility === 'team' &&
    session.repositoryUrl &&
    viewerId !== grant.owner_user_id
  ) {
    const repository = cloudCodeRepositoryLabel(session.repositoryUrl);
    const refusal = await linkedOwnerReadRefusal(ownerDb, viewerId, repository, VIEWER_NOT_LINKED);
    if (refusal) throw new CloudCodeSharedRepositoryError(repository, refusal);
  }
  const [terminalEntries, { turns, truncated }, ownerName] = await Promise.all([
    listCloudCodeTerminalEntries(ownerDb, owner, grant.session_id),
    readCloudCodeAgentTurnWindow(ownerDb, owner, grant.session_id),
    readOwnerName(ownerDb, grant.owner_user_id),
  ]);
  return {
    visibility: grant.share_visibility,
    ownerName,
    title: session.title,
    repositoryUrl: session.repositoryUrl,
    workingBranch: session.workingBranch,
    baseBranch: session.baseBranch,
    pullRequestUrl: session.pullRequestUrl,
    pullRequestNumber: session.pullRequestNumber,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    terminalEntries,
    turns,
    turnsTruncated: truncated,
  };
}
