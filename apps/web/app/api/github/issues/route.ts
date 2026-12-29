import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { getUserScopedDb } from '@/lib/server/rls-db';
import {
  GitHubAuthorizationRevokedError,
  GitHubTemporarilyUnavailableError,
  describeGitHubTokenFailure,
  gitHubTemporaryFailureError,
  listGitHubIssues,
  postIssueComment,
} from '@/lib/github-app';
import { githubAccessRefusalError } from '@/lib/github-installation-access';
import {
  GitHubWriteAccessError,
  resolveRepositoryToken,
  type GitHubRepositoryAct,
} from '@/lib/github-write-access';
import { getUserGithubInstallations } from '@/lib/user-connector-tools';
import { buildIssueContextBlock } from '../webhook/pr-diff-prompt';

export const runtime = 'nodejs';

const REPOSITORY_SEGMENT = /^[A-Za-z0-9._-]{1,100}$/;
const MAX_ISSUE_COMMENT_LENGTH = 60_000;

interface Repository {
  owner: string;
  repo: string;
  token: string;
}

/**
 * The installation that can reach this repository, on the signed-in account's
 * own standing there: reading needs the repository in the set the account
 * proved it can see, commenting (which posts as the App) needs it in the set
 * the account can push to. The token is narrowed to this repository and act.
 */
async function resolveRepository(
  userId: string,
  owner: string,
  repo: string,
  act: GitHubRepositoryAct,
): Promise<Repository> {
  if (!REPOSITORY_SEGMENT.test(owner) || !REPOSITORY_SEGMENT.test(repo)) {
    throw createError.validation('owner and repo must be GitHub name segments');
  }
  let resolved: Awaited<ReturnType<typeof resolveRepositoryToken>>;
  try {
    resolved = await resolveRepositoryToken(
      await getUserGithubInstallations(userId),
      owner,
      repo,
      act,
    );
  } catch (error) {
    if (error instanceof GitHubWriteAccessError) throw createError.forbidden(error.message);
    const failure = describeGitHubTokenFailure(
      error,
      repo,
      act === 'read_issue' ? 'read' : 'write',
    );
    if (failure?.kind === 'refused') throw githubAccessRefusalError(failure.refusal);
    if (failure?.kind === 'temporary') throw gitHubTemporaryFailureError(failure.error);
    throw error;
  }
  if (!resolved) {
    throw createError.notFound('No connected GitHub installation proved access to that repository');
  }
  return { owner, repo, token: resolved.token };
}

function reauthorizationResponse(error: GitHubAuthorizationRevokedError): NextResponse {
  return NextResponse.json(
    {
      error: {
        code: 'github_reauthorization_required',
        message: error.message,
        ...(error.installUrl ? { installUrl: error.installUrl } : {}),
      },
    },
    { status: 403 },
  );
}

async function handleList(request: NextRequest) {
  const { userId } = await getUserScopedDb(request);
  const limited = await withRateLimit(request, 'chat-conversation', `user:${userId}`);
  if (limited) return limited;

  const query = request.nextUrl.searchParams;
  const target = await resolveRepository(
    userId,
    query.get('owner') ?? '',
    query.get('repo') ?? '',
    'read_issue',
  );
  const stateParam = query.get('state');
  const state = stateParam === 'closed' || stateParam === 'all' ? stateParam : 'open';

  try {
    const issues = await listGitHubIssues(target.token, target.owner, target.repo, {
      state,
      ...(query.get('labels') ? { labels: query.get('labels') as string } : {}),
    });
    return NextResponse.json({
      issues: issues.map((issue) => ({
        ...issue,
        // Issue text is written by anyone with a GitHub account, so what a
        // model may read is the fenced form rather than the raw body.
        agentContext: buildIssueContextBlock(issue),
      })),
    });
  } catch (error) {
    if (error instanceof GitHubAuthorizationRevokedError) return reauthorizationResponse(error);
    if (error instanceof GitHubTemporarilyUnavailableError) {
      throw gitHubTemporaryFailureError(error);
    }
    throw error;
  }
}

async function handleComment(request: NextRequest) {
  const { userId } = await getUserScopedDb(request);
  const limited = await withRateLimit(request, 'chat-conversation', `user:${userId}`);
  if (limited) return limited;
  const csrfError = await requireCsrfToken(request, userId);
  if (csrfError) return csrfError as NextResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw createError.validation('Invalid JSON request body');
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw createError.validation('Request body must be an object');
  }
  const input = body as Record<string, unknown>;
  const issueNumber = input['issueNumber'];
  const comment = input['body'];
  if (typeof issueNumber !== 'number' || !Number.isSafeInteger(issueNumber) || issueNumber <= 0) {
    throw createError.validation('issueNumber must be a positive integer');
  }
  if (typeof comment !== 'string' || !comment.trim()) {
    throw createError.validation('body is required');
  }
  if (comment.length > MAX_ISSUE_COMMENT_LENGTH) {
    throw createError.validation('body is too long');
  }

  const target = await resolveRepository(
    userId,
    typeof input['owner'] === 'string' ? input['owner'] : '',
    typeof input['repo'] === 'string' ? input['repo'] : '',
    'comment',
  );
  try {
    await postIssueComment(target.token, target.owner, target.repo, issueNumber, comment);
  } catch (error) {
    if (error instanceof GitHubAuthorizationRevokedError) return reauthorizationResponse(error);
    throw error;
  }
  return NextResponse.json({ posted: true });
}

export const GET = withErrorHandler(handleList);
export const POST = withErrorHandler(handleComment);
