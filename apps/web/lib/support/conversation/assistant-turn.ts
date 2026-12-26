import 'server-only';

import type { NextRequest } from 'next/server';
import {
  EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
  SupportAssistantPayloadSchema,
  SupportCaseHandoverSchema,
  type SupportProductSurface,
} from '@agiworkforce/cloud-contracts/support';

import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { isSupportAgentEnabled } from '@/lib/support/agent';
import { MIN_ATTEMPT_MS } from '@/lib/support/agent/answer/model-route';
import { runSupportAssistantTurn } from '@/lib/support/agent/turn';
import type { SupportTurnThreadMessage, SupportTurnViewer } from '@/lib/support/agent/turn-types';
import { READ_TIMEOUT_MS } from '@/lib/support/agent/turn/account-work';
import { dispatchSupportNotifications } from '@/lib/support/notifications/dispatch';
import { openOrReopenCase } from '@/lib/support/tickets/case-service';
import { createSupportToolInvoker } from '@/lib/support/tools';
import { getCurrentUserRlsDb } from '@/lib/server/rls-db';
import { resolveActiveOrganizationId } from '@/lib/services/active-workspace-service';

import {
  SUPPORT_ASSISTANT_TURNS_PER_REQUEST,
  SUPPORT_MESSAGE_ROUTE_MAX_DURATION_SECONDS,
} from './config';
import { supportModelCallGate } from './model-call-gate';
import { recordReviewItem, type ReviewSignal } from './review';
import {
  appendAssistantMessage,
  claimAssistantTurn,
  failAssistantTurn,
  getConversationById,
  handBackAssistantTurn,
  listMessageRows,
  releaseAssistantTurn,
  type TurnLease,
} from './store';
import { toMessageView, type ConversationRow, type MessageRow } from './views';

/** The thread rows a turn reads: enough for context, bounded for cost. */
const TURN_THREAD_ROWS = 200;

/** Leaves time inside maxDuration to persist the reply and release the lease. */
const TURN_DEADLINE_MS = (SUPPORT_MESSAGE_ROUTE_MAX_DURATION_SECONDS - 10) * 1000;

/** What a turn may need for its account reads and one model call; with less it would only fail. */
const TURN_MIN_MS = READ_TIMEOUT_MS + MIN_ATTEMPT_MS;

export interface AssistantTurnRequest {
  request: NextRequest;
  conversation: Pick<ConversationRow, 'id' | 'surface' | 'page_path' | 'product_surface'>;
  ownerSessionKey: string;
  userId: string | null;
  viewer: SupportTurnViewer;
  lease: TurnLease;
}

/**
 * Resolves the viewer while the request's identity is readable (before
 * after()); a failure answers without the workspace rather than not at all.
 */
export async function resolveTurnViewer(
  request: NextRequest,
  userId: string | null,
): Promise<SupportTurnViewer> {
  if (!userId) return { isSignedIn: false, userId: null, organizationId: null };
  try {
    const scope = await getCurrentUserRlsDb();
    const organizationId =
      scope?.userId === userId
        ? await resolveActiveOrganizationId(scope.db, userId, request)
        : null;
    return { isSignedIn: true, userId, organizationId };
  } catch (error) {
    logger.warn(
      { error: error instanceof Error ? error.message : String(error) },
      '[support-conversation] viewer workspace unavailable; answering without it',
    );
    return { isSignedIn: true, userId, organizationId: null };
  }
}

/**
 * Answers every customer message the lease covers, then any that arrived while
 * it ran, one turn at a time (at most SUPPORT_ASSISTANT_TURNS_PER_REQUEST), and
 * sends what those turns queued: a case the assistant opened alerts the team now,
 * not when some other request happens to dispatch. Never throws: a failure
 * becomes an assistant_unavailable event, so the customer is never left waiting
 * on a reply that will not come.
 */
export async function runAssistantTurns(input: AssistantTurnRequest): Promise<void> {
  try {
    await answerWaitingMessages(input);
  } finally {
    await dispatchSupportNotifications(getNeonDb(), { limit: 10 }).catch((error: unknown) =>
      logger.error(
        { error: error instanceof Error ? error.message : String(error) },
        '[support-conversation] alerts queued by the turn were not sent',
      ),
    );
  }
}

/**
 * Answers a question the customer asked before a specialist gave the conversation back to
 * the assistant. The turn acts for the conversation's owner, whose question it is, never for
 * the specialist who handed it over. Returns whether there was anything to answer.
 */
export async function answerReturnedConversation(input: {
  request: NextRequest;
  conversationId: string;
}): Promise<boolean> {
  const db = getNeonDb();
  const lease = await claimAssistantTurn(db, input.conversationId, { unattended: true });
  if (!lease) return false;
  const conversation = await getConversationById(db, input.conversationId);
  if (!conversation) return false;
  const userId = conversation.owner_user_id;
  await runAssistantTurns({
    request: input.request,
    conversation,
    ownerSessionKey: conversation.owner_session_key,
    userId,
    viewer: { isSignedIn: userId !== null, userId, organizationId: null },
    lease,
  });
  return true;
}

async function answerWaitingMessages(input: AssistantTurnRequest): Promise<void> {
  const db = getNeonDb();
  const deadline = {
    signal: AbortSignal.timeout(TURN_DEADLINE_MS),
    at: Date.now() + TURN_DEADLINE_MS,
  };
  let lease: TurnLease | null = input.lease;

  for (let turn = 0; lease && turn < SUPPORT_ASSISTANT_TURNS_PER_REQUEST; turn += 1) {
    if (deadline.at - Date.now() < TURN_MIN_MS) break;
    const current: TurnLease = lease;
    try {
      if (!(await isSupportAgentEnabled())) {
        await failAssistantTurn(db, {
          conversationId: input.conversation.id,
          token: current.token,
          retryable: false,
        });
        return;
      }
      await answerOnce(input, current, deadline);
      lease = await releaseAssistantTurn(db, {
        conversationId: input.conversation.id,
        lease: current,
      });
    } catch (error) {
      logger.error(
        {
          conversationId: input.conversation.id,
          error: error instanceof Error ? error.message : String(error),
        },
        '[support-conversation] assistant turn failed',
      );
      await failAssistantTurn(db, {
        conversationId: input.conversation.id,
        token: current.token,
        retryable: true,
      }).catch((failure: unknown) =>
        logger.error(
          { error: failure instanceof Error ? failure.message : String(failure) },
          '[support-conversation] could not record the failed turn',
        ),
      );
      return;
    }
  }
  if (lease) {
    // More messages arrived than this request may answer, or has time for: the next send or
    // read claims them, instead of the customer waiting out this lease.
    await handBackAssistantTurn(db, { conversationId: input.conversation.id, lease });
  }
}

/**
 * The thread a turn reads: what is settled first, then the customer messages it answers, so it
 * ends with the newest of them. A reply written while those messages arrived is stored after
 * them but answers what came before, and "yes please" means nothing without it. A customer
 * message past the lease belongs to the next turn.
 */
function turnThread(
  rows: readonly MessageRow[],
  lease: Pick<TurnLease, 'throughSeq'>,
  answeredSeq: number,
): SupportTurnThreadMessage[] {
  const views = rows.map(toMessageView);
  const lastSpecialist = views.findLast(
    (view) => view.author === 'agent' && view.kind === 'message' && view.seq <= lease.throughSeq,
  );
  const settledThrough = Math.max(answeredSeq, lastSpecialist?.seq ?? 0);
  const waiting = views.filter(
    (view) => view.author === 'user' && view.seq > settledThrough && view.seq <= lease.throughSeq,
  );
  const settled = views.filter((view) => view.author !== 'user' || view.seq <= settledThrough);
  return [...settled, ...waiting].map((view) => ({
    seq: view.seq,
    author: view.author,
    kind: view.kind,
    eventType: view.eventType,
    body: view.body,
    createdAt: view.createdAt,
    payload: view.payload,
  }));
}

const NEED_CONTACT_LINE =
  'A person on the support team can take this over. Choose "Talk to a person" and leave an email address they can reply to.';

async function customerIsReachable(
  db: Pick<ReturnType<typeof getNeonDb>, 'query'>,
  conversationId: string,
): Promise<boolean> {
  const rows = await db.query<{ reachable: boolean }>(
    `select (owner_user_id is not null or contact_email is not null) as reachable
       from public.support_handoff_sessions where id = $1`,
    [conversationId],
  );
  return rows[0]?.reachable === true;
}

async function answerOnce(
  input: AssistantTurnRequest,
  lease: TurnLease,
  deadline: { signal: AbortSignal; at: number },
): Promise<void> {
  const db = getNeonDb();
  const conversationId = input.conversation.id;
  const rows = await listMessageRows(db, conversationId, {
    after: Math.max(0, lease.throughSeq - TURN_THREAD_ROWS),
    limit: TURN_THREAD_ROWS * 2,
  });
  const [current] = await db.query<{ ai_answered_seq: string | number; ticket_id: string | null }>(
    `select s.ai_answered_seq, t.id as ticket_id
       from public.support_handoff_sessions s
       left join public.support_tickets t on t.handoff_session_id = s.id
      where s.id = $1`,
    [conversationId],
  );
  const thread = turnThread(rows, lease, Number(current?.ai_answered_seq ?? 0));

  // Signed out, the registry offers only what needs no account, such as the service status.
  const tools = await createSupportToolInvoker({
    db,
    conversationId,
    viewer: { kind: 'customer', userId: input.userId, sessionKey: input.ownerSessionKey },
  });

  const result = await runSupportAssistantTurn({
    conversationId,
    ticketId: current?.ticket_id ?? null,
    thread,
    viewer: input.viewer,
    surface: input.conversation.surface === 'marketing' ? 'marketing' : 'app',
    page: input.conversation.page_path,
    admitModelCall: supportModelCallGate(input.request, input.userId),
    tools,
    signal: deadline.signal,
    deadlineAt: deadline.at,
  });

  const payload = SupportAssistantPayloadSchema.safeParse(result.payload);
  if (!payload.success) {
    logger.warn(
      { conversationId, issues: payload.error.issues.length },
      '[support-conversation] assistant payload did not fit the contract; stored without it',
    );
  }
  const storedPayload = payload.success ? payload.data : EMPTY_SUPPORT_ASSISTANT_PAYLOAD;

  // A case is opened only when the support team can answer someone: a signed-in
  // owner, or a contact email. Otherwise the reply asks for one instead of
  // claiming a hand-over that did not happen.
  const reachable = await customerIsReachable(db, conversationId);
  const escalate = result.recommendation.kind === 'escalate_now' && reachable;
  const body =
    result.recommendation.kind === 'escalate_now' && !reachable
      ? NEED_CONTACT_LINE
      : result.body.trim();

  await db.transaction(async (tx) => {
    const stored = await appendAssistantMessage(tx, {
      conversationId,
      lease,
      body,
      payload:
        result.recommendation.kind === 'escalate_now' && !reachable
          ? { ...storedPayload, humanOffered: true, turn: 'ask' as const }
          : storedPayload,
    });
    if (!stored) {
      logger.info(
        { conversationId, path: result.trace.path },
        '[support-conversation] assistant reply discarded: no longer handling the conversation',
      );
      return;
    }
    const recommendation = result.recommendation;
    if (escalate && recommendation.kind === 'escalate_now') {
      await openOrReopenCase(tx, {
        conversationId,
        escalationReason: recommendation.reason,
        category: recommendation.category,
        priority: recommendation.priority,
        handover: SupportCaseHandoverSchema.parse(recommendation.handover),
        productSurface:
          (input.conversation.product_surface as SupportProductSurface | null) ?? null,
        actor: { kind: 'ai' },
      });
    }

    // What staff should review: the server's own signals, never the model's text.
    const seq = Number(stored.seq);
    const signals: ReviewSignal[] = [];
    const abstention = payload.success ? payload.data.abstention : null;
    if (abstention)
      signals.push({ conversationId, messageSeq: seq, kind: 'abstention', reason: abstention });
    if (result.trace.knowledgeConflict) {
      signals.push({
        conversationId,
        messageSeq: seq,
        kind: 'knowledge_conflict',
        reason: 'article_contradicts_team',
      });
    }
    for (const run of result.toolRuns) {
      if (run.status === 'failed') {
        signals.push({ conversationId, messageSeq: seq, kind: 'tool_failure', reason: run.tool });
      }
    }
    if (
      escalate &&
      recommendation.kind === 'escalate_now' &&
      recommendation.reason === 'ai_unable'
    ) {
      signals.push({
        conversationId,
        messageSeq: seq,
        kind: 'ai_unable_escalation',
        reason: 'ai_unable',
      });
    }
    for (const signal of signals) await recordReviewItem(tx, signal);
  });

  logger.info(
    {
      conversationId,
      intent: result.trace.intent,
      path: result.trace.path,
      // Knowledge-gap signals for review: never in the thread or the customer payload.
      rejectedBy: result.trace.rejectedBy,
      knowledgeConflict: result.trace.knowledgeConflict,
      toolRuns: result.toolRuns.length,
      escalated: escalate,
    },
    '[support-conversation] assistant answered',
  );
}
