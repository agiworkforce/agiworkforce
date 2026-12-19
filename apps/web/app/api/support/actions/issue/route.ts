import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { getNeonDb } from '@/lib/server/neon-db';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { issueSupportActionToken } from '@/lib/support/actions/issue';
import { SupportActionRefusal } from '@/lib/support/actions/types';
import {
  SupportActionIssueRequestSchema,
  type SupportActionIssueResponse,
} from '@agiworkforce/cloud-contracts/support';

import { refusalResponse } from '../refusal-response';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

/**
 * The single-use confirmation token for an action card in the caller's own
 * support conversation, minted when they open it. The card is re-checked
 * against the account first, and the token is never stored or shown to anyone
 * but this caller.
 */
async function handlePost(request: NextRequest) {
  const { userId } = await getUserScopedDb(request, { resolveOrganization: false });

  const csrfError = await requireCsrfToken(request, userId);
  if (csrfError) return csrfError as NextResponse;

  const rateLimited = await withRateLimit(request, 'support-action-issue', userId);
  if (rateLimited) return rateLimited;

  const parsed = SupportActionIssueRequestSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    throw createError.validation('Invalid request body', parsed.error.issues);
  }

  try {
    const proposal = await issueSupportActionToken({
      db: getNeonDb(),
      userId,
      conversationId: parsed.data.conversationId,
      proposalId: parsed.data.proposalId,
      request,
    });
    const body: SupportActionIssueResponse = { proposal };
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof SupportActionRefusal) return refusalResponse(error);
    throw error;
  }
}

export const POST = withErrorHandler(handlePost);
