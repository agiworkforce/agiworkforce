import 'server-only';

import { randomUUID } from 'node:crypto';

import {
  COUNCIL_MESSAGE_METADATA_KEY,
  type CouncilResolvedSeat,
  type CouncilStartRequest,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { getModelMetadataById } from '@agiworkforce/types';

import { applySecretHandlingToTexts } from '@/app/api/llm/v1/chat/completions/lib/secret-handling-gate';
import { admitConversationTurn } from '@/app/api/llm/v1/chat/completions/lib/conversation-turn-admission';
import { persistConversationMessage } from '@/app/api/chat/conversations/[id]/messages/lib/persist-message';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { moderateManagedPrompt } from '@/lib/moderation';
import { transitionCloudAgentRun } from '@/lib/services/cloud-agent-run-service';
import { enforceManagedContentSafetyPreference } from '@/lib/services/managed-content-safety-service';
import { startCouncilWorkflow } from '@/lib/workflows/start-council-workflow';

import { readCouncilContext } from './context';
import { councilReference, COUNCIL_WORKING_TEXT, writeCouncilMessage } from './finish';
import { prepareCouncil, refusePreparedCouncil } from './prepare';
import { sharedPromptTokens } from './resources';
import type { CouncilAgentState, CouncilState } from './state';
import { insertCouncil, loadCouncil, type CouncilKey } from './store';
import { COUNCIL_REQUEST_PREFIX } from './run-id';

type StartInput = Required<
  Pick<
    CouncilStartRequest,
    'requestId' | 'conversationId' | 'userMessageId' | 'assistantMessageId' | 'objective'
  >
> &
  Pick<CouncilStartRequest, 'parentMessageId' | 'config'> & {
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

const SECRET_REFUSED =
  'This was not sent because it appears to contain a secret, such as an API key or access token. Remove it and try again.';

/** The request as it may be sent on: allowed by policy, with secrets handled the way the person set. */
async function screen(
  db: DatabaseAdapter,
  userId: string,
  texts: { objective: string; contextText: string },
): Promise<{ objective: string; contextText: string }> {
  const moderation = moderateManagedPrompt({ userId, segments: [texts.objective] });
  if (!moderation.allowed) throw createError.badRequest(moderation.refusal).asUserSafe();
  const safety = await enforceManagedContentSafetyPreference(db, {
    userId,
    prompt: texts.objective,
  });
  if (!safety.allowed) throw createError.badRequest(safety.refusal).asUserSafe();
  const secrets = await applySecretHandlingToTexts(userId, [texts.objective, texts.contextText]);
  if (secrets.action === 'blocked') throw createError.badRequest(SECRET_REFUSED).asUserSafe();
  return {
    objective: secrets.texts[0] ?? texts.objective,
    contextText: secrets.texts[1] ?? texts.contextText,
  };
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

  const [existing] = await db.query<{ id: string }>(
    `select id from public.cloud_agent_runs
      where user_id = $1 and request_id = $2 and organization_id is not distinct from $3::uuid`,
    [userId, requestId, organizationId],
  );
  if (existing) {
    const known = await loadCouncil(db, { runId: existing.id, userId, organizationId });
    if (known) return known;
    throw createError.conflict('This council did not start. Send your message again.').asUserSafe();
  }

  const [working] = await db.query<{ id: string }>(
    `select run.id from public.cloud_agent_runs run
       join public.councils council on council.run_id = run.id and council.user_id = run.user_id
      where run.user_id = $1 and run.conversation_id = $2
        and run.organization_id is not distinct from $3::uuid
        and run.completed_at is null and run.cancellation_requested_at is null
        and run.state <> 'paused'
      limit 1`,
    [userId, request.conversationId, organizationId],
  );
  if (working) {
    throw createError
      .conflict('A council is already working in this chat. Wait for it, or stop it first.')
      .asUserSafe();
  }

  const contextText = await readCouncilContext(db, {
    ...scope,
    from: request.parentMessageId ?? null,
    question: request.objective,
  });
  const screened = await screen(db, userId, { objective: request.objective, contextText });
  const prepared = await prepareCouncil({
    db,
    userId,
    organizationId,
    planTier,
    config: request.config ?? null,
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
          ? 'Something is still running in this chat. Wait for it to finish, then start the council.'
          : 'Your plan’s other work is still running. Wait for some of it to finish, then start the council.',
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
        objective: screened.objective,
        contextText: screened.contextText,
        config: prepared.config,
        estimate: { ...prepared.estimate, typicalMicrousd: prepared.typicalMicrousd },
        funding: prepared.payer.funding,
        spendLimitMicrousd: prepared.limitMicrousd,
        agents,
      }),
    );
    const council = await loadCouncil(db, key);
    if (!council) throw new Error('A new council could not be read');
    await persistConversationMessage({
      db,
      scope,
      message: {
        id: request.userMessageId,
        role: 'user',
        content: request.objective,
        ...(request.parentMessageId !== undefined ? { parentId: request.parentMessageId } : {}),
      },
    });
    await persistConversationMessage({
      db,
      scope,
      message: {
        id: request.assistantMessageId,
        role: 'assistant',
        content: COUNCIL_WORKING_TEXT,
        model: adjudicator.model,
        parentId: request.userMessageId,
        metadata: { [COUNCIL_MESSAGE_METADATA_KEY]: councilReference(council, 'running') },
      },
    });
    await startCouncilWorkflow(db, { ...key, launchId: council.launchId });
    return council;
  } catch (error) {
    await abandon(db, key);
    logger.error({ error, runId: key.runId }, '[council] a council could not be started');
    throw error;
  }
}

/** Ends a council that never began, so nothing in the chat waits for it. */
async function abandon(db: DatabaseAdapter, key: CouncilKey): Promise<void> {
  try {
    await transitionCloudAgentRun(db, { userId: key.userId, runId: key.runId, state: 'failed' });
    const council = await loadCouncil(db, key);
    if (council) await writeCouncilMessage(db, key, { ...council, outcome: 'failed' }, 'failed');
  } catch (error) {
    logger.error({ error, runId: key.runId }, '[council] a council that did not start stayed open');
  }
}
