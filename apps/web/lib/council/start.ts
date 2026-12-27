import 'server-only';

import { randomUUID } from 'node:crypto';

import {
  COUNCIL_MESSAGE_METADATA_KEY,
  COUNCIL_NOTICES,
  type CouncilResolvedSeat,
  type CouncilStartRequest,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  getModelMetadataById,
  TERMINAL_AGENT_TASK_STATES,
  type AgentTaskState,
} from '@agiworkforce/types';

import { admitConversationTurn } from '@/app/api/llm/v1/chat/completions/lib/conversation-turn-admission';
import { persistConversationMessage } from '@/app/api/chat/conversations/[id]/messages/lib/persist-message';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { transitionCloudAgentRun } from '@/lib/services/cloud-agent-run-service';

import { reconcileCouncil } from './advance';
import { readCouncilContext } from './context';
import { councilReference } from './finish';
import { anotherCouncilWorks, COUNCIL_ALREADY_WORKS, launchCouncil, PLAN_IS_BUSY } from './launch';
import { prepareCouncil, refusePreparedCouncil } from './prepare';
import { sharedPromptTokens } from './resources';
import { COUNCIL_REQUEST_PREFIX, isCouncilRequestId } from './run-id';
import { screenCouncilTexts, withWritten, writtenInConfig } from './screen';
import { agentsWith, type CouncilAgentState, type CouncilState } from './state';
import { insertCouncil, loadCouncil, wasLaunched, type CouncilKey } from './store';

type StartInput = Required<
  Pick<
    CouncilStartRequest,
    'requestId' | 'conversationId' | 'userMessageId' | 'assistantMessageId' | 'objective'
  >
> &
  Pick<
    CouncilStartRequest,
    'parentMessageId' | 'config' | 'attached' | 'limit' | 'onlyIfStarted'
  > & {
    surface: NonNullable<CouncilStartRequest['surface']>;
  };

/** One agent per seat, with names nobody else has, so agents can write to each other by name. */
export function seatAgents(
  config: { seats: ReadonlyArray<{ id: string; instructions?: string; effort?: string | null }> },
  seats: readonly CouncilResolvedSeat[],
): CouncilAgentState[] {
  const totals = new Map<string, number>();
  for (const seat of seats) totals.set(seat.name, (totals.get(seat.name) ?? 0) + 1);
  const used = new Map<string, number>();
  return seats.map((seat, position) => {
    const own = config.seats.find((entry) => entry.id === seat.seatId);
    const index = (used.get(seat.name) ?? 0) + 1;
    used.set(seat.name, index);
    if (!seat.model) throw new Error('A council seat has no model');
    return {
      id: randomUUID(),
      key: seat.seatId,
      seatId: seat.seatId,
      position,
      function: seat.function,
      role: seat.role,
      name: (totals.get(seat.name) ?? 0) > 1 ? `${seat.name} ${index}` : seat.name,
      instructions: own?.instructions ?? '',
      responsibility: '',
      model: seat.model,
      replacedModel: null,
      effort: own?.effort ?? null,
      answerLabel: null,
      team: null,
      isLead: false,
      parentId: null,
      depth: 0,
      control: 'active' as const,
    };
  });
}

const IS_STARTING = 'This council is still starting. Try again in a moment.';
const DID_NOT_START = 'This council did not start. Send your message again.';
/** Room for what the person attached beside the chat, which is kept whole first. */
const MOST_ATTACHED_CHARS = 200_000;

function attachedText(attached: CouncilStartRequest['attached']): string {
  if (!attached || attached.length === 0) return '';
  const entries = attached.map(
    ({ title, url, text }) => `## ${title.replace(/\s+/gu, ' ')}${url ? ` (${url})` : ''}\n${text}`,
  );
  return `The person attached this:\n\n${entries.join('\n\n').slice(0, MOST_ATTACHED_CHARS)}`;
}

/**
 * Starts a council and puts it in the chat. The same request id gives the same
 * council back, so a repeated send never starts a second one.
 */
export async function startCouncil(input: {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
  planTier: string;
  request: StartInput;
}): Promise<CouncilState> {
  const { db, userId, organizationId, planTier, request } = input;
  const scope = { conversationId: request.conversationId, userId, organizationId };
  const requestId = `${COUNCIL_REQUEST_PREFIX}${request.requestId}`;

  const [existing] = await db.query<{ id: string; state: AgentTaskState }>(
    `select id, state from public.cloud_agent_runs
      where user_id = $1 and request_id = $2 and organization_id is not distinct from $3::uuid`,
    [userId, requestId, organizationId],
  );
  if (existing) {
    const key = { runId: existing.id, userId, organizationId };
    const known = await loadCouncil(db, key);
    if (!known) {
      throw TERMINAL_AGENT_TASK_STATES.has(existing.state)
        ? createError.conflict(DID_NOT_START).asUserSafe()
        : // The first press of this request is still at it, so this is no answer to either.
          createError.serviceUnavailable(IS_STARTING).asUserSafe();
    }
    const over = known.outcome !== null || TERMINAL_AGENT_TASK_STATES.has(known.runState);
    if (over && known.tasks.length === 0) throw createError.conflict(DID_NOT_START).asUserSafe();
    if (over || known.runState === 'paused' || request.onlyIfStarted) return known;
    if (await wasLaunched(db, key)) return known;
    // Its first start was lost between the council and the workflow. It is made good here.
    return begin(db, key, known, request);
  }

  if (request.onlyIfStarted) {
    throw createError.notFound('This council did not start.').asUserSafe();
  }
  if (await anotherCouncilWorks(db, { ...scope, requestId })) {
    throw createError.conflict(COUNCIL_ALREADY_WORKS).asUserSafe();
  }

  const context = await readCouncilContext(db, {
    ...scope,
    from: request.parentMessageId ?? null,
    question: request.objective,
  });
  const { written, attached, known } = await screenCouncilTexts(db, userId, {
    written: [request.objective, ...(request.config ? writtenInConfig(request.config) : [])],
    attached: [attachedText(request.attached)],
    known: [context.instructionsText, context.contextText],
  });
  const [instructionsText = '', chat = ''] = known;
  const screened = {
    objective: written[0] ?? request.objective,
    instructionsText,
    contextText: [chat, ...attached].filter((text) => text !== '').join('\n\n---\n\n'),
  };
  const prepared = await prepareCouncil({
    db,
    userId,
    organizationId,
    planTier,
    config: request.config ? withWritten(request.config, written.slice(1)) : null,
    limit: request.limit,
    conversationId: request.conversationId,
    sharedTokens: sharedPromptTokens(screened),
  });
  refusePreparedCouncil(prepared);
  const agents = seatAgents(prepared.config, prepared.seats);
  const adjudicator = agents.find((agent) => agent.function === 'adjudicator');
  if (!adjudicator) throw new Error('A council has no adjudicator');

  const admission = await admitConversationTurn(db, {
    userId,
    requestId,
    conversationId: request.conversationId,
    originSurface: request.surface,
    workMode: 'agiwork',
    provider: getModelMetadataById(adjudicator.model)?.provider ?? 'council',
    model: adjudicator.model,
    planTier,
  });
  if (!admission.admitted) {
    throw createError
      .conflict(
        'activeRun' in admission
          ? isCouncilRequestId(admission.activeRun.requestId)
            ? COUNCIL_ALREADY_WORKS
            : 'Something is still running in this chat. Wait for it to finish, then start the council.'
          : PLAN_IS_BUSY,
      )
      .asUserSafe();
  }
  const key: CouncilKey = { runId: admission.run.id, userId, organizationId };
  try {
    await db.transaction((tx) =>
      insertCouncil(tx, {
        runId: key.runId,
        userId,
        userMessageId: request.userMessageId,
        assistantMessageId: request.assistantMessageId,
        ...screened,
        maxEffort: prepared.maxEffort,
        config: prepared.config,
        estimate: { ...prepared.estimate, typicalMicrousd: prepared.typicalMicrousd },
        funding: prepared.payer.funding,
        spendLimitMicrousd: prepared.limitMicrousd,
        limitations: prepared.limitations,
        agents,
      }),
    );
    const council = await loadCouncil(db, key);
    if (!council) throw new Error('A new council could not be read');
    return await begin(db, key, council, request);
  } catch (error) {
    await abandon(db, key);
    logger.error({ error, runId: key.runId }, '[council] a council could not be started');
    throw error;
  }
}

/** Puts the council in the chat and hands it to its workflow. Every part of it may be repeated. */
async function begin(
  db: DatabaseAdapter,
  key: CouncilKey,
  council: CouncilState,
  request: StartInput,
): Promise<CouncilState> {
  const scope = {
    conversationId: request.conversationId,
    userId: key.userId,
    organizationId: key.organizationId,
  };
  const [adjudicator] = agentsWith(council, 'adjudicator');
  await persistConversationMessage({
    db,
    scope,
    message: {
      id: request.userMessageId,
      role: 'user',
      content: council.objective,
      ...(request.parentMessageId !== undefined ? { parentId: request.parentMessageId } : {}),
    },
  });
  await persistConversationMessage({
    db,
    scope,
    message: {
      id: request.assistantMessageId,
      role: 'assistant',
      content: COUNCIL_NOTICES.working,
      ...(adjudicator ? { model: adjudicator.model } : {}),
      parentId: request.userMessageId,
      metadata: { [COUNCIL_MESSAGE_METADATA_KEY]: councilReference(council, 'running') },
    },
  });
  await launchCouncil(db, key, council.launchId);
  return council;
}

/** Ends a council that never began, so nothing in the chat waits for it. */
async function abandon(db: DatabaseAdapter, key: CouncilKey): Promise<void> {
  try {
    await transitionCloudAgentRun(db, { userId: key.userId, runId: key.runId, state: 'failed' });
    await reconcileCouncil(db, key);
  } catch (error) {
    logger.error({ error, runId: key.runId }, '[council] a council that did not start stayed open');
  }
}
