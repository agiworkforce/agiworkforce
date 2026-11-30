import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  AgentTaskStateSchema,
  MANAGED_CLOUD_AGENT_RUNS_SEARCH_HEADER,
  MANAGED_CLOUD_AGENT_RUNS_SEARCH_SUPPORTED,
  ManagedCloudAgentRunRequestIdSchema,
  ManagedCloudAgentRunSearchTextSchema,
} from '@agiworkforce/cloud-contracts';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { createError } from '@/lib/errors';
import {
  getCorsHeaders,
  getSecurityHeaders,
  handleCorsPreflightRequest,
  withCorsRoute,
} from '@/lib/cors';
import { getUserScopedDb } from '@/lib/server/rls-db';
import type { CloudWorkMode } from '@agiworkforce/types';
import {
  findActiveCloudAgentRunForConversation,
  listCloudAgentRuns,
} from '@/lib/services/cloud-agent-run-service';
import {
  decodeCloudAgentRunCursor,
  encodeCloudAgentRunCursor,
} from '@/lib/services/cloud-agent-run-cursor';
import { searchCloudAgentRuns } from '@/lib/services/cloud-agent-run-search';

export const runtime = 'nodejs';
export const maxDuration = 30;

const DEFAULT_ACTIVE_STATES = [
  'queued',
  'running',
  'paused',
  'awaiting_input',
  'ready_for_review',
] as const;
const ConversationIdSchema = z.string().uuid();
const ProjectIdSchema = z.string().uuid();
const AgentIdSchema = z.string().uuid();

const AGI_WORK_MODES = ['agiwork'] as const satisfies readonly CloudWorkMode[];

async function handleGet(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'agent-run-follow');
  if (rateLimitResponse) return rateLimitResponse;

  const url = new URL(request.url);
  const rawStates = url.searchParams.getAll('state');
  const parsedRequestIds = z
    .array(ManagedCloudAgentRunRequestIdSchema)
    .max(1)
    .safeParse(url.searchParams.getAll('requestId'));
  const parsedStates = z
    .array(AgentTaskStateSchema)
    .min(1)
    .max(AgentTaskStateSchema.options.length)
    .safeParse(rawStates.length > 0 ? [...new Set(rawStates)] : DEFAULT_ACTIVE_STATES);
  const rawLimit = url.searchParams.get('limit') ?? '25';
  const parsedLimit = z.coerce.number().int().min(1).max(100).safeParse(rawLimit);
  const rawSearch = url.searchParams.get('q');
  const parsedSearch =
    rawSearch === null ? undefined : ManagedCloudAgentRunSearchTextSchema.safeParse(rawSearch);
  const rawAgentId = url.searchParams.get('agentId');
  const parsedAgentId = rawAgentId === null ? undefined : AgentIdSchema.safeParse(rawAgentId);
  if (
    !parsedRequestIds.success ||
    !parsedStates.success ||
    !parsedLimit.success ||
    parsedSearch?.success === false ||
    parsedAgentId?.success === false
  ) {
    throw createError.validation('Invalid Cloud task list parameters');
  }

  const { db, userId } = await getUserScopedDb(request);

  const rawConversationId = url.searchParams.get('conversationId');
  if (rawConversationId !== null) {
    const parsedConversationId = ConversationIdSchema.safeParse(rawConversationId);
    if (!parsedConversationId.success) {
      throw createError.validation('Invalid Cloud task list parameters');
    }
    const active = await findActiveCloudAgentRunForConversation(db, {
      userId,
      conversationId: parsedConversationId.data,
    });
    return NextResponse.json(
      { runs: active ? [active] : [], nextCursor: null },
      { headers: { ...getCorsHeaders(request), ...getSecurityHeaders() } },
    );
  }

  // A project page asks for its own work. The run carries no project; the
  // conversation does, so the filter is applied through the join rather than by
  // fetching every run and discarding most of them client side.
  const rawProjectId = url.searchParams.get('projectId');
  let projectId: string | undefined;
  if (rawProjectId !== null) {
    const parsedProjectId = ProjectIdSchema.safeParse(rawProjectId);
    if (!parsedProjectId.success) {
      throw createError.validation('Invalid Cloud task list parameters');
    }
    projectId = parsedProjectId.data;
  }

  // Tasks is the AGI Work surface: it lists the runs that mode produced and
  // nothing else. An ordinary `chat` turn also writes a cloud_agent_runs row,
  // so without this filter every conversation showed up here as a "task".
  // A request id names one run of this user, so that lookup is not a listing
  // and finds a chat turn too: a phone ended before the response headers
  // arrived knows its turn only by the request id it sent.
  // An agent's thread runs as chat, and the agent's own list is every run of it,
  // so naming an agent lifts the Work filter. The list stays the caller's own runs.
  const agentId = parsedAgentId?.data;
  const requestId = parsedRequestIds.data[0];
  const listInput = {
    userId,
    states: parsedStates.data,
    requestId,
    before: decodeCloudAgentRunCursor(url.searchParams.get('cursor')),
    limit: parsedLimit.data,
    ...(requestId || agentId ? {} : { workModes: AGI_WORK_MODES }),
    ...(projectId ? { projectId } : {}),
    ...(agentId ? { agentId } : {}),
  };
  const page = parsedSearch
    ? await searchCloudAgentRuns(db, { ...listInput, text: parsedSearch.data })
    : await listCloudAgentRuns(db, listInput);
  return NextResponse.json(
    { runs: page.runs, nextCursor: encodeCloudAgentRunCursor(page.next) },
    {
      headers: {
        ...getCorsHeaders(request),
        ...getSecurityHeaders(),
        [MANAGED_CLOUD_AGENT_RUNS_SEARCH_HEADER]: MANAGED_CLOUD_AGENT_RUNS_SEARCH_SUPPORTED,
      },
    },
  );
}

export const GET = withCorsRoute(withErrorHandler(handleGet));

export function OPTIONS(request: NextRequest) {
  return (
    handleCorsPreflightRequest(request) ??
    new NextResponse(null, { status: 204, headers: getSecurityHeaders() })
  );
}
