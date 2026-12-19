import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { SupportActionProposal } from '@agiworkforce/cloud-contracts/support';

import { resolveToolSubject } from '@/lib/support/tools/subject';
import { SupportToolRefusal } from '@/lib/support/tools/types';
import { issueConversationActionToken, isConversationActionId } from './conversation-actions';
import { conversationActionSpec } from './conversation-registry';
import { SupportActionRefusal } from './types';

const NOT_FOUND = () =>
  new SupportActionRefusal(
    'SUPPORT_ACTION_PROPOSAL_SPENT',
    410,
    'That offer is no longer open. Ask again and confirm the new one.',
  );

/**
 * The confirmation token for a card already in a conversation, for its
 * signed-in owner only. The conversation must still be theirs and the proposal
 * must be one of its open ones; anything else answers as spent, so a guessed
 * id reveals nothing.
 */
export async function issueSupportActionToken(input: {
  db: DatabaseAdapter;
  userId: string;
  conversationId: string;
  proposalId: string;
  request?: Request;
  now?: Date;
}): Promise<SupportActionProposal> {
  try {
    const subject = await resolveToolSubject(input.db, input.conversationId, {
      kind: 'customer',
      userId: input.userId,
      sessionKey: input.userId,
    });
    if (subject.accountUserId !== input.userId) throw NOT_FOUND();
  } catch (error) {
    if (error instanceof SupportToolRefusal) throw NOT_FOUND();
    throw error;
  }
  const [row] = await input.db.query<{ action_id: string }>(
    `select action_id from public.support_action_proposals
      where id = $1 and user_id = $2 and conversation_ref = $3 and consumed_at is null
      limit 1`,
    [input.proposalId, input.userId, input.conversationId],
  );
  if (!row || !isConversationActionId(row.action_id)) throw NOT_FOUND();
  return issueConversationActionToken(conversationActionSpec(row.action_id), {
    db: input.db,
    userId: input.userId,
    conversationId: input.conversationId,
    proposalId: input.proposalId,
    now: input.now ?? new Date(),
    ...(input.request ? { request: input.request } : {}),
  });
}
