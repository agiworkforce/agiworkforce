import 'server-only';

import { randomUUID } from 'node:crypto';
import { NextRequest, after } from 'next/server';
import { getDefaultAutoRoutingProfile } from '@agiworkforce/types';

import {
  gateAgentTurn,
  startAgentTurn,
} from '@/app/api/llm/v1/chat/completions/lib/agent-turn-start';
import {
  authorizeServerStartedTurn,
  type AuthGateSuccess,
} from '@/app/api/llm/v1/chat/completions/lib/auth-gate';
import { admitConversationTurn } from '@/app/api/llm/v1/chat/completions/lib/conversation-turn-admission';
import {
  withManagedTurnSlot,
  type ManagedTurnSlotHold,
} from '@/app/api/llm/v1/chat/completions/lib/turn-slot';
import { boundDurableTurnStream } from '@/lib/workflows/durable-stream-bounds';
import type { UserScopedDb } from '@/lib/server/rls-db';
import { readAgentThread } from '@/lib/services/custom-agent-service';

import { loadThreadModelMessages } from './thread-model-messages';

/**
 * What the model reads when control comes back. It is the platform speaking,
 * not the person: fixed text the server wrote, sent only to the model in this
 * turn's context, and never saved as a message in the thread.
 */
export const COMPUTER_HANDOVER_NOTICE =
  '[Automatic notice from the cloud computer. The person did not type this.] The person has handed the cloud computer back to you. Whatever they did there is on the screen now. Take a fresh screenshot before your next step, then carry on with the task you were working on.';

export type AgentContinuationResult =
  | { started: true; runId: string }
  | { started: false; reason: 'no-thread' | 'busy' | 'refused' | 'unavailable' };

async function drain(stream: ReadableStream<Uint8Array>): Promise<void> {
  const reader = stream.getReader();
  try {
    while (!(await reader.read()).done) {
      // Nobody is watching this turn; reading it is what lets it finish and settle.
    }
  } catch {
    // The run's own settlement records how it ended.
  } finally {
    reader.releaseLock();
  }
}

/**
 * Starts the turn that carries on after the person hands the cloud computer
 * back, in that agent's own thread. It is an ordinary turn: the same gates, the
 * same request processing, the same managed reservation and the same plan limit
 * on concurrent turns as any other, through the one function a resumed run also
 * starts through. The limit is held for the turn's whole life, which is why the
 * stream is read to its end here, though nobody is looking at it.
 *
 * The caller is an account a route or the lapse sweep has already authenticated
 * and scoped, so this works as well with no credential in hand: a closed tab, a
 * cookie-only release and the sweep all start the same turn. `request` only
 * names the deployment the turn runs in.
 */
export async function startAgentContinuation(input: {
  request: NextRequest;
  agentId: string;
  scope: UserScopedDb;
}): Promise<AgentContinuationResult> {
  const authResult = await authorizeServerStartedTurn(input.scope.userId);
  if (!authResult) return { started: false, reason: 'refused' };
  let outcome: AgentContinuationResult = { started: false, reason: 'busy' };
  await withManagedTurnSlot(
    { userId: authResult.userId, planTier: authResult.subscription.plan_tier },
    async (hold) => {
      outcome = await start(input.request, authResult, input.agentId, input.scope, hold);
      return new Response(null, { status: 204 });
    },
  );
  return outcome;
}

async function start(
  request: NextRequest,
  authResult: AuthGateSuccess,
  agentId: string,
  scope: UserScopedDb,
  hold: ManagedTurnSlotHold,
): Promise<AgentContinuationResult> {
  const { userId } = authResult;
  const { db } = scope;

  const thread = await readAgentThread(db, agentId, userId);
  if (!thread) return { started: false, reason: 'no-thread' };
  const conversationId = thread.conversationId;

  // No client is in the loop: the platform starts this turn for the person, with no token.
  if (await gateAgentTurn(request, authResult, 'automation')) {
    return { started: false, reason: 'refused' };
  }

  const history = await loadThreadModelMessages(db, conversationId);

  const started = await startAgentTurn({
    request,
    authResult,
    db,
    // Nobody is known to be reading: an agent with no level of its own asks
    // before changes, whatever the account allows.
    attendance: 'unattended',
    prepare: async () => {
      // No credential travels with the turn: the caller is already authorized.
      const headers = new Headers({
        'content-type': 'application/json',
        'idempotency-key': randomUUID(),
      });
      return {
        request: new NextRequest(request.url, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: getDefaultAutoRoutingProfile().id,
            stream: true,
            conversation_id: conversationId,
            assistant_message_id: randomUUID(),
            ...(history.leafId ? { assistant_parent_id: history.leafId } : {}),
            messages: [...history.messages, { role: 'user', content: COMPUTER_HANDOVER_NOTICE }],
          }),
        }),
        options: { scopedDbPromise: Promise.resolve(scope) },
      };
    },
    run: async (processed) => {
      const admission = await admitConversationTurn(db, {
        userId,
        requestId: processed.requestId,
        conversationId,
        originSurface: 'api',
        workMode: 'chat',
        provider: processed.provider,
        model: processed.chatRequest.model,
        planTier: processed.subscriptionTier,
      });
      return admission.admitted ? { runId: admission.run.id } : { busy: true };
    },
    closeRunOnStartFailure: true,
    turn: {
      onDurableUnavailable: 'fail',
      signal: request.signal,
      completionReason: 'agent_computer_continuation_completed',
      cancellationReason: 'agent_computer_continuation_cancelled',
    },
    onRefused: async () => undefined,
    logContext: 'The cloud computer continuation',
  });
  if (!started.ok) {
    return { started: false, reason: started.reason };
  }

  const { processed, runId, turn } = started;
  const stream =
    turn.transport === 'durable' && turn.workflowRunId
      ? boundDurableTurnStream({
          readable: turn.readable,
          db,
          userId,
          runId,
          workflowRunId: turn.workflowRunId,
          requestId: processed.requestId,
        })
      : turn.readable;
  const settled = drain(stream);
  hold.holdUntil(settled);
  try {
    after(() => settled);
  } catch {
    // Outside a request scope nothing needs to keep the function alive.
  }
  return { started: true, runId };
}
