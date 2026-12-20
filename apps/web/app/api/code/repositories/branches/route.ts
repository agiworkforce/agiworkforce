import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { planIncludesAgiCode } from '@agiworkforce/types';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { e2bProvisioningReady } from '@/lib/e2b/gate';
import {
  GitHubInstallationUnverifiedError,
  GitHubTemporarilyUnavailableError,
  assertRepositoryIsVerified,
  describeGitHubTemporaryFailure,
  describeGitHubTokenFailure,
  getInstallationAccessToken,
  listGitHubRepositoryBranches,
  readPublicRepositoryToken,
} from '@/lib/github-app';
import {
  GitHubInstallationAccessError,
  describeGitHubInstallationRefusal,
  githubAccessRefusalError,
  isGitHubPermissionGap,
} from '@/lib/github-installation-access';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';
import { getUserGithubInstallations } from '@/lib/user-connector-tools';

export const runtime = 'nodejs';

const GITHUB_SCOPE = { resolveOrganization: false } as const;

const BRANCHES_PER_PAGE = 100;
const BRANCHES_MAX_PAGES = 10;
const BRANCHES_MAX_ITEMS = 1000;
const REPOSITORY_FULL_NAME = /^([a-zA-Z0-9._-]+)\/([a-zA-Z0-9._-]+)$/;

function parseInstallationId(request: NextRequest): number {
  const raw = request.nextUrl.searchParams.get('installationId') ?? '';
  const installationId = Number(raw);
  if (!Number.isSafeInteger(installationId) || installationId <= 0) {
    throw createError.validation('"installationId" must be a positive integer');
  }
  return installationId;
}

function parseRepository(request: NextRequest): { owner: string; name: string; fullName: string } {
  const fullName = (request.nextUrl.searchParams.get('repository') ?? '').trim();
  const match = REPOSITORY_FULL_NAME.exec(fullName);
  if (!match?.[1] || !match[2]) {
    throw createError.validation('"repository" must be written as owner/name');
  }
  return { owner: match[1], name: match[2], fullName };
}

/** A temporary GitHub failure as the reader's "try again shortly"; anything else unchanged. */
function gitHubOutageOrSelf(error: unknown): unknown {
  return error instanceof GitHubTemporarilyUnavailableError
    ? createError.serviceUnavailable(describeGitHubTemporaryFailure(error)).asUserSafe()
    : error;
}

async function handleList(request: NextRequest) {
  const rateLimited = await withRateLimit(request, 'default');
  if (rateLimited) return rateLimited;

  const { db, userId } = await getUserScopedDb(request, GITHUB_SCOPE);
  const installationId = parseInstallationId(request);
  const repository = parseRepository(request);

  if (!e2bProvisioningReady()) {
    throw createError.capabilityUnavailable(
      'Managed Code is not enabled for this deployment, so branches cannot be listed.',
    );
  }
  const planTier = await resolveEntitledPlanTier(db, userId);
  if (!planIncludesAgiCode(planTier)) {
    throw createError.capabilityUnavailable(
      'Your plan does not include managed Code sessions, so branches cannot be listed.',
    );
  }

  const installation = (await getUserGithubInstallations(userId)).find(
    (candidate) => candidate.installationId === installationId,
  );
  if (!installation) {
    throw createError.notFound('That GitHub installation is not connected to this account');
  }
  try {
    assertRepositoryIsVerified(
      installation.installationId,
      installation.verifiedRepositories,
      repository.fullName,
    );
  } catch (error) {
    logger.info({ error, installationId }, 'Branch listing refused an unverified repository');
    throw createError.validation(
      error instanceof GitHubInstallationUnverifiedError
        ? 'This GitHub connection was made before repository access was checked. Reconnect GitHub to list its branches.'
        : 'That repository is not one this GitHub connection proved access to. Choose a repository from the list.',
    );
  }

  const listing = {
    perPage: BRANCHES_PER_PAGE,
    maxPages: BRANCHES_MAX_PAGES,
    maxItems: BRANCHES_MAX_ITEMS,
  };
  try {
    const token = await getInstallationAccessToken(installationId, {
      repositories: [repository.name],
      permissions: { contents: 'read' },
    });
    return NextResponse.json(
      await listGitHubRepositoryBranches(token, repository.owner, repository.name, listing),
    );
  } catch (error) {
    logger.warn(
      { err: error, installationId, repository: repository.fullName },
      '[github] branches could not be listed for a repository',
    );
    const outage = gitHubOutageOrSelf(error);
    if (outage !== error) throw outage;
    if (error instanceof GitHubInstallationAccessError) {
      // A public repository's branches are readable without Contents access, so
      // a permission gap only matters for a private one.
      if (isGitHubPermissionGap(error.kind)) {
        const publicToken = await readPublicRepositoryToken(
          installationId,
          repository.owner,
          repository.name,
        ).catch((visibilityError: unknown) => {
          throw gitHubOutageOrSelf(visibilityError);
        });
        if (publicToken) {
          return NextResponse.json(
            await listGitHubRepositoryBranches(
              publicToken,
              repository.owner,
              repository.name,
              listing,
            ).catch(() => {
              throw createError.serviceUnavailable(
                'GitHub did not answer with the repository branches',
              );
            }),
          );
        }
      }
      throw githubAccessRefusalError(
        describeGitHubInstallationRefusal(error, repository.name, 'read'),
      );
    }
    const failure = describeGitHubTokenFailure(error, repository.name, 'read');
    if (failure?.kind === 'refused') throw githubAccessRefusalError(failure.refusal);
    throw createError.serviceUnavailable('GitHub did not answer with the repository branches');
  }
}

export const GET = withErrorHandler(handleList);
