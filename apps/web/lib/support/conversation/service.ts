import 'server-only';

import { randomUUID } from 'node:crypto';

import {
  SupportCaseHandoverSchema,
  type SupportCaseCategory,
  type SupportCustomerEscalationReason,
  type SupportCustomerMessageView,
  type SupportDiagnostics,
  type SupportEventMessageView,
  type SupportProductSurface,
  type SupportResponseCommitment,
} from '@agiworkforce/cloud-contracts/support';

import { getNeonDb } from '@/lib/server/neon-db';
import {
  closeCaseForCustomer,
  noteCustomerMessage,
  onCustomerMessage,
  openOrReopenCase,
} from '@/lib/support/tickets/case-service';

import { bumpConversationAccessEpoch, requestStartsAssistant } from './access-token';
import { SupportConversationError } from './errors';
import { storedHandover } from './stored-handover';
import {
  appendConversationEvent,
  appendCustomerMessage,
  claimAssistantTurn,
  closeConversation,
  findRepeatedCustomerSend,
  getOwnedConversation,
  lockConversation,
  setContactEmail,
  type CustomerMessageResult,
  type TurnLease,
} from './store';
import type { ConversationRow } from './views';

/**
 * Customer-side orchestration: the conversation store plus the case service,
 * in one transaction per request, conversation row locked first.
 */

async function requireOwned(
  ownerSessionKey: string,
  conversationId: string,
): Promise<ConversationRow> {
  const conversation = await getOwnedConversation(getNeonDb(), ownerSessionKey, conversationId);
  if (!conversation) {
    throw new SupportConversationError('conversation_not_found', 'Support conversation not found');
  }
  return conversation;
}

export interface SendResult {
  stored: CustomerMessageResult;
  events: SupportEventMessageView[];
  /** Set when this request should run the assistant after the response. */
  lease: TurnLease | null;
  conversation: ConversationRow;
}

/**
 * Stores the customer's message and lets the case react (a finished case
 * reopens, a waiting one moves back to support). Then claims the assistant's
 * turn if the assistant handles the conversation and no turn is live; the
 * caller runs it after the response.
 */
export async function sendCustomerMessage(input: {
  conversationId: string;
  ownerSessionKey: string;
  clientMessageId: string;
  body: string;
  /** The request reached this conversation through an emailed access link. */
  viaAccessLink: boolean;
}): Promise<SendResult> {
  const db = getNeonDb();
  const { stored, events } = await db.transaction(async (tx) => {
    const stored = await appendCustomerMessage(tx, {
      conversationId: input.conversationId,
      ownerSessionKey: input.ownerSessionKey,
      clientMessageId: input.clientMessageId,
      body: input.body,
      via: input.viaAccessLink ? 'access_link' : null,
    });
    const events: SupportEventMessageView[] = [];
    if (stored.replayed) return { stored, events };
    if (stored.reopened) {
      events.push(
        await appendConversationEvent(tx, {
          conversationId: input.conversationId,
          eventType: 'conversation_reopened',
          body: 'You reopened this conversation.',
          payload: { by: 'customer' },
        }),
      );
    }
    const caseResult = await onCustomerMessage(tx, {
      conversationId: input.conversationId,
      messageSeq: stored.message.seq,
      at: new Date(stored.message.createdAt),
      via: stored.message.payload.via ?? null,
    });
    events.push(...caseResult.events);
    return { stored, events };
  });

  const after = await requireOwned(input.ownerSessionKey, input.conversationId);
  // A retried send claims too: the first try may have stored the message and died before its
  // own claim. A message already answered leaves nothing to claim.
  const lease = requestStartsAssistant({
    viaAccessLink: input.viaAccessLink,
    ownerUserId: after.owner_user_id,
  })
    ? await claimAssistantTurn(db, input.conversationId)
    : null;
  const conversation = lease
    ? await requireOwned(input.ownerSessionKey, input.conversationId)
    : after;
  return { stored, events, lease, conversation };
}

export interface EscalateResult {
  conversation: ConversationRow;
  commitment: SupportResponseCommitment | null;
  /** What the customer added, as the message it became. */
  message: SupportCustomerMessageView | null;
  events: SupportEventMessageView[];
  alreadyOpen: boolean;
}

/**
 * The customer asks for a person: opens (or reopens) the case and moves the
 * conversation to human_requested, through the case service. A signed-out
 * customer must leave an email the support team can reply to.
 */
export async function escalateConversation(input: {
  conversationId: string;
  ownerSessionKey: string;
  userId: string | null;
  reason: SupportCustomerEscalationReason;
  details: string | null;
  /** The app's own name for `details`: a request retried with it says them once, however late. */
  clientMessageId?: string | null;
  contactEmail: string | null;
  category: SupportCaseCategory | null;
  diagnostics: SupportDiagnostics | null;
}): Promise<EscalateResult> {
  const before = await requireOwned(input.ownerSessionKey, input.conversationId);
  if (!input.userId && !input.contactEmail && !before.contact_email) {
    throw new SupportConversationError(
      'contact_email_required',
      'Leave an email address so the support team can reply.',
    );
  }

  const learned = await storedHandover(getNeonDb(), input.conversationId);
  const category = input.category ?? learned.category;
  const { opened, message } = await getNeonDb().transaction(async (tx) => {
    await lockConversation(tx, input.conversationId);
    // What they add for the specialist is a message of theirs like any other, so both sides
    // read it in the conversation. A request sent twice says it once.
    const said = input.details
      ? await appendCustomerMessage(tx, {
          conversationId: input.conversationId,
          ownerSessionKey: input.ownerSessionKey,
          clientMessageId:
            input.clientMessageId ??
            (await findRepeatedCustomerSend(tx, {
              conversationId: input.conversationId,
              body: input.details,
            })) ??
            randomUUID(),
          body: input.details,
        })
      : null;
    if (!input.userId && input.contactEmail) {
      await setContactEmail(tx, {
        conversationId: input.conversationId,
        email: input.contactEmail,
      });
    }
    const result = await openOrReopenCase(tx, {
      conversationId: input.conversationId,
      escalationReason: input.reason,
      ...(category ? { category } : {}),
      handover: SupportCaseHandoverSchema.parse({
        ...learned.handover,
        ...(input.details ? { issue: input.details } : {}),
      }),
      productSurface: (before.product_surface as SupportProductSurface | null) ?? null,
      actor: { kind: 'customer', userId: input.userId },
      diagnostics: input.diagnostics,
    });
    if (said && !said.replayed && !result.created) {
      const at = new Date(said.message.createdAt);
      const { conversationId } = input;
      if (result.alreadyOpen) {
        // The request itself changed nothing, so support learns of these words as of any others.
        await onCustomerMessage(tx, { conversationId, messageSeq: said.message.seq, at });
      } else {
        await noteCustomerMessage(tx, { conversationId, at });
      }
    }
    return { opened: result, message: said?.message ?? null };
  });

  return {
    conversation: await requireOwned(input.ownerSessionKey, input.conversationId),
    commitment: opened.commitment,
    message,
    events: opened.events,
    alreadyOpen: opened.alreadyOpen,
  };
}

/**
 * The customer closes the conversation: a case still open is resolved (or
 * closed when no longer needed) by the case service, then the conversation
 * records how it ended. A later message reopens both.
 */
export async function closeCustomerConversation(input: {
  conversationId: string;
  ownerSessionKey: string;
  outcome: 'resolved' | 'no_longer_needed';
}): Promise<{ conversation: ConversationRow; events: SupportEventMessageView[] }> {
  const before = await requireOwned(input.ownerSessionKey, input.conversationId);
  const events = await getNeonDb().transaction(async (tx) => {
    await lockConversation(tx, input.conversationId);
    const caseEvents = before.ticket_id
      ? (
          await closeCaseForCustomer(tx, {
            conversationId: input.conversationId,
            outcome: input.outcome,
          })
        ).events
      : [];
    // A finished conversation's emailed links stop working.
    await bumpConversationAccessEpoch(tx, input.conversationId);
    await closeConversation(tx, {
      conversationId: input.conversationId,
      resolution:
        input.outcome === 'no_longer_needed'
          ? 'abandoned'
          : before.ticket_id
            ? 'human'
            : 'ai_confirmed',
    });
    const closed = await appendConversationEvent(tx, {
      conversationId: input.conversationId,
      eventType: 'conversation_closed',
      body: 'You closed this conversation. Writing here again reopens it.',
      payload: { by: 'customer' },
    });
    return [...caseEvents, closed];
  });
  return {
    conversation: await requireOwned(input.ownerSessionKey, input.conversationId),
    events,
  };
}

export { requireOwned as requireOwnedConversation };
