import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type {
  SupportActionFact,
  SupportActionProposal,
} from '@agiworkforce/cloud-contracts/support';
import type { z } from 'zod';

import { logger } from '@/lib/logger';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  digestsMatch,
  hashActionParams,
  hashConfirmationToken,
  mintConfirmationToken,
  SUPPORT_CONFIRMATION_TOKEN_TTL_MS,
} from './confirmation-token';
import { SupportActionRefusal } from './types';

/**
 * Actions the assistant offers inside a support conversation (D-2026-12-13-06):
 * file a refund, cancel at the period end, resume. Each is a proposal bound to
 * one account and one conversation. Its card is computed on the server from the
 * account's current state and stored with the proposal; the customer's client
 * gets a single-use token for it only when the signed-in owner opens the card
 * (`issueConversationActionToken`), and execution re-computes the card and
 * refuses when it no longer matches what the customer saw. The model's choice to
 * offer an action authorizes nothing.
 */

export const CONVERSATION_ACTION_IDS = [
  'request_refund',
  'cancel_subscription_at_period_end',
  'resume_subscription',
] as const;

export type ConversationActionId = (typeof CONVERSATION_ACTION_IDS)[number];

export function isConversationActionId(value: string): value is ConversationActionId {
  return (CONVERSATION_ACTION_IDS as readonly string[]).includes(value);
}

export interface ConversationActionContext {
  /** Service connection: the proposal, conversation and run tables are not user-readable. */
  db: DatabaseAdapter;
  userId: string;
  conversationId: string;
  now: Date;
}

/** The card the customer confirms, and the server facts it was computed from. */
export interface PreparedConversationAction {
  summary: string;
  effects: string[];
  facts: SupportActionFact[];
  reversible: boolean;
  /**
   * The values the card states that execution must still find true (an amount,
   * an effective date). Stored with the proposal; a different value at issue or
   * confirm time voids the card.
   */
  expectation: Record<string, string | number | boolean | null>;
}

export interface ConversationActionResult {
  outcome: 'ok' | 'denied' | 'failed';
  /** One customer-ready sentence. */
  message: string;
  facts: SupportActionFact[];
}

export interface ConversationActionSpec<P> {
  id: ConversationActionId;
  title: string;
  params: z.ZodType<P>;
  prepare(context: ConversationActionContext, params: P): Promise<PreparedConversationAction>;
  execute(
    context: ConversationActionContext & { proposalId: string; request?: Request },
    params: P,
    prepared: PreparedConversationAction,
  ): Promise<ConversationActionResult>;
}

interface StoredParams<P> {
  conversationId: string;
  params: P;
  expectation: PreparedConversationAction['expectation'];
  card: Omit<PreparedConversationAction, 'expectation'>;
}

interface ProposalRow {
  id: string;
  action_id: string;
  params: unknown;
  params_hash: string;
  expires_at: string | Date;
  consumed_at: string | Date | null;
}

function sameExpectation(
  a: PreparedConversationAction['expectation'],
  b: PreparedConversationAction['expectation'],
): boolean {
  return hashActionParams(a) === hashActionParams(b);
}

function toProposal(
  id: string,
  spec: { id: string; title: string },
  card: Omit<PreparedConversationAction, 'expectation'>,
  expiresAt: Date,
  token?: string,
): SupportActionProposal {
  return {
    proposalId: id,
    actionId: spec.id,
    title: spec.title,
    summary: card.summary,
    effects: card.effects,
    facts: card.facts,
    reversible: card.reversible,
    expiresAt: expiresAt.toISOString(),
    ...(token ? { confirmationToken: token } : {}),
  };
}

async function auditAttempt(input: {
  userId: string;
  phase: 'propose' | 'issue' | 'confirm';
  actionId: string;
  proposalId: string | null;
  outcome: 'success' | 'denied' | 'failure';
  reason?: string;
  request?: Request;
}): Promise<void> {
  try {
    await recordAuditEvent({
      userId: input.userId,
      eventType: input.phase === 'confirm' ? 'support_action_confirmed' : 'support_action_proposed',
      outcome: input.outcome,
      severity: input.outcome === 'success' ? 'info' : 'warning',
      ...(input.request ? { request: input.request } : {}),
      surface: 'web',
      detail: {
        resourceType: 'support_action',
        ...(input.proposalId ? { resourceId: input.proposalId } : {}),
        source: 'support_agent',
        status: input.phase,
        variant: input.actionId,
        ...(input.reason ? { reason: input.reason } : {}),
      },
    });
  } catch (error) {
    logger.error(
      { error, userId: input.userId, actionId: input.actionId, phase: input.phase },
      'Failed to record support conversation action attempt',
    );
  }
}

/**
 * Prepare the card on the server and store it as a proposal. The returned card
 * carries no token: it is safe to store in the conversation and to show the model.
 */
export async function proposeConversationAction<P>(
  spec: ConversationActionSpec<P>,
  context: ConversationActionContext,
  rawParams: unknown,
): Promise<SupportActionProposal> {
  const parsed = spec.params.safeParse(rawParams ?? {});
  if (!parsed.success) {
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_INVALID_PARAMS',
      400,
      'That request is missing something the action needs, so nothing was done.',
    );
  }
  const prepared = await spec.prepare(context, parsed.data);
  const { expectation, ...card } = prepared;
  const stored: StoredParams<P> = {
    conversationId: context.conversationId,
    params: parsed.data,
    expectation,
    card,
  };
  // The token is minted and thrown away: the owner's client asks for a fresh one when it opens the card.
  const { hash } = mintConfirmationToken();
  const expiresAt = new Date(context.now.getTime() + SUPPORT_CONFIRMATION_TOKEN_TTL_MS);
  const [row] = await context.db.query<{ id: string }>(
    `insert into public.support_action_proposals
       (user_id, action_id, params, params_hash, token_hash, surface, conversation_ref, expires_at)
     values ($1, $2, $3::jsonb, $4, $5, 'web', $6, $7)
     returning id`,
    [
      context.userId,
      spec.id,
      JSON.stringify(stored),
      hashActionParams(stored),
      hash,
      context.conversationId,
      expiresAt.toISOString(),
    ],
  );
  if (!row) throw new Error('Failed to record a support conversation action proposal');
  await auditAttempt({
    userId: context.userId,
    phase: 'propose',
    actionId: spec.id,
    proposalId: row.id,
    outcome: 'success',
  });
  return toProposal(row.id, spec, card, expiresAt);
}

/** The card of a stored proposal, for a replayed tool run; null once spent or another account's. */
export async function readConversationActionCard(
  db: DatabaseAdapter,
  input: { proposalId: string; userId: string; conversationId: string },
  spec: { id: string; title: string },
): Promise<SupportActionProposal | null> {
  const [row] = await db.query<ProposalRow>(
    `select id, action_id, params, params_hash, expires_at, consumed_at
       from public.support_action_proposals
      where id = $1 and user_id = $2 and conversation_ref = $3 and action_id = $4
      limit 1`,
    [input.proposalId, input.userId, input.conversationId, spec.id],
  );
  if (!row || row.consumed_at) return null;
  const stored = row.params as StoredParams<unknown>;
  return toProposal(row.id, spec, stored.card, new Date(row.expires_at));
}

async function readOpenProposal<P>(
  db: DatabaseAdapter,
  spec: ConversationActionSpec<P>,
  input: { proposalId: string; userId: string; conversationId: string },
): Promise<{ row: ProposalRow; stored: StoredParams<P>; params: P } | null> {
  const [row] = await db.query<ProposalRow>(
    `select id, action_id, params, params_hash, expires_at, consumed_at
       from public.support_action_proposals
      where id = $1 and user_id = $2 and conversation_ref = $3
      limit 1`,
    [input.proposalId, input.userId, input.conversationId],
  );
  if (!row || row.consumed_at || row.action_id !== spec.id) return null;
  if (!digestsMatch(hashActionParams(row.params), row.params_hash)) return null;
  const stored = row.params as StoredParams<P>;
  const parsed = spec.params.safeParse(stored.params);
  if (!parsed.success || stored.conversationId !== input.conversationId) return null;
  return { row, stored, params: parsed.data };
}

const SPENT = () =>
  new SupportActionRefusal(
    'SUPPORT_ACTION_PROPOSAL_SPENT',
    410,
    'That offer is no longer open. Ask again and confirm the new one.',
  );

const CHANGED = () =>
  new SupportActionRefusal(
    'SUPPORT_ACTION_PROPOSAL_SPENT',
    409,
    'Something on your account changed since this was offered, so nothing was done. Ask again to see the current offer.',
  );

async function voidProposal(
  db: DatabaseAdapter,
  proposalId: string,
  userId: string,
): Promise<void> {
  await db.execute(
    `update public.support_action_proposals
        set consumed_at = now(), outcome = 'denied'
      where id = $1 and user_id = $2 and consumed_at is null`,
    [proposalId, userId],
  );
}

/**
 * Mint the single-use token for a card the signed-in owner has opened. The card
 * is computed again first; if the account changed since it was offered, the
 * offer is void and the customer is asked to ask again.
 */
export async function issueConversationActionToken<P>(
  spec: ConversationActionSpec<P>,
  context: ConversationActionContext & { proposalId: string; request?: Request },
): Promise<SupportActionProposal> {
  const open = await readOpenProposal(context.db, spec, context);
  if (!open) {
    await auditAttempt({
      userId: context.userId,
      phase: 'issue',
      actionId: spec.id,
      proposalId: context.proposalId,
      outcome: 'denied',
      reason: 'not_open',
      ...(context.request ? { request: context.request } : {}),
    });
    throw SPENT();
  }
  const prepared = await spec.prepare(context, open.params);
  if (!sameExpectation(prepared.expectation, open.stored.expectation)) {
    await voidProposal(context.db, context.proposalId, context.userId);
    await auditAttempt({
      userId: context.userId,
      phase: 'issue',
      actionId: spec.id,
      proposalId: context.proposalId,
      outcome: 'denied',
      reason: 'changed',
      ...(context.request ? { request: context.request } : {}),
    });
    throw CHANGED();
  }
  const { raw, hash } = mintConfirmationToken();
  const expiresAt = new Date(context.now.getTime() + SUPPORT_CONFIRMATION_TOKEN_TTL_MS);
  const rotated = await context.db.execute(
    `update public.support_action_proposals
        set token_hash = $3, expires_at = $4
      where id = $1 and user_id = $2 and consumed_at is null`,
    [context.proposalId, context.userId, hash, expiresAt.toISOString()],
  );
  if (rotated !== 1) throw SPENT();
  return toProposal(context.proposalId, spec, open.stored.card, expiresAt, raw);
}

/**
 * Execute a confirmed conversation action. The proposal is claimed with its
 * token in one statement (single use), the card is computed again and must
 * match what the customer confirmed, and only then does the action run.
 */
export async function confirmConversationAction<P>(
  spec: ConversationActionSpec<P>,
  input: {
    userId: string;
    proposalId: string;
    confirmationToken: string;
    now: Date;
    request?: Request;
  },
): Promise<ConversationActionResult & { conversationId: string }> {
  const db = getNeonDb();
  const tokenHash = hashConfirmationToken(input.confirmationToken);
  const [claimed] = await db.query<ProposalRow & { conversation_ref: string | null }>(
    `update public.support_action_proposals
        set consumed_at = now(), outcome = 'executing'
      where id = $1 and user_id = $2 and token_hash = $3 and action_id = $4
        and consumed_at is null and expires_at > now() and conversation_ref is not null
      returning id, action_id, params, params_hash, expires_at, consumed_at, conversation_ref`,
    [input.proposalId, input.userId, tokenHash, spec.id],
  );
  if (!claimed?.conversation_ref) {
    await auditAttempt({
      userId: input.userId,
      phase: 'confirm',
      actionId: spec.id,
      proposalId: input.proposalId,
      outcome: 'denied',
      reason: 'claim_rejected',
      ...(input.request ? { request: input.request } : {}),
    });
    throw SPENT();
  }
  const conversationId = claimed.conversation_ref;
  const finalize = async (outcome: 'success' | 'failure' | 'denied', reason?: string) => {
    await db.execute(
      `update public.support_action_proposals set outcome = $3 where id = $1 and user_id = $2`,
      [claimed.id, input.userId, outcome],
    );
    await auditAttempt({
      userId: input.userId,
      phase: 'confirm',
      actionId: spec.id,
      proposalId: claimed.id,
      outcome,
      ...(reason ? { reason } : {}),
      ...(input.request ? { request: input.request } : {}),
    });
  };

  const stored = claimed.params as StoredParams<P>;
  const parsed = spec.params.safeParse(stored?.params);
  if (
    !digestsMatch(hashActionParams(claimed.params), claimed.params_hash) ||
    !parsed.success ||
    stored.conversationId !== conversationId
  ) {
    await finalize('denied', 'params_mismatch');
    throw CHANGED();
  }
  const context = { db, userId: input.userId, conversationId, now: input.now };
  let prepared: PreparedConversationAction;
  try {
    prepared = await spec.prepare(context, parsed.data);
  } catch (error) {
    await finalize('denied', error instanceof SupportActionRefusal ? error.code : 'prepare_failed');
    throw error;
  }
  if (!sameExpectation(prepared.expectation, stored.expectation)) {
    await finalize('denied', 'changed');
    throw CHANGED();
  }

  let result: ConversationActionResult;
  try {
    result = await spec.execute(
      { ...context, proposalId: claimed.id, ...(input.request ? { request: input.request } : {}) },
      parsed.data,
      prepared,
    );
  } catch (error) {
    await finalize(
      error instanceof SupportActionRefusal ? 'denied' : 'failure',
      error instanceof SupportActionRefusal ? error.code : 'execution_failed',
    );
    throw error;
  }
  await finalize(
    result.outcome === 'ok' ? 'success' : result.outcome === 'denied' ? 'denied' : 'failure',
  );
  return { ...result, conversationId };
}
