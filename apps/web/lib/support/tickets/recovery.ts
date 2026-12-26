import 'server-only';

import { createHash } from 'node:crypto';

import { accountAccessDecision } from '@/lib/auth/account-status';
import { getClientIp, logSecurityEvent, recordAuditEvent } from '@/lib/security-audit';
import { readEnrolledAt } from '@/lib/server/account-security/store';
import { getIdentityProvider } from '@/lib/server/identity';
import { getNeonDb } from '@/lib/server/neon-db';
import { finishIntentRevocation, revokeEveryOtherSession } from '@/lib/server/session-revocation';

import { bumpConversationAccessEpoch, lockConversation } from '@/lib/support/conversation';

import { openCaseFromIntake } from './intake';
import { TicketNotFoundError } from './service';
import { getRecoveryCase } from './store';
import {
  OPEN_TICKET_STATUSES,
  RECOVERY_TICKET_SUBJECT,
  type RecoveryAction,
  type RecoveryLoss,
} from '@agiworkforce/cloud-contracts/support';

const LOSS_COPY: Readonly<Record<RecoveryLoss, string>> = {
  password: 'The password, and the emailed reset did not work',
  email: 'Access to the email address on the account',
  factor: 'The two-factor device and its backup codes',
};

interface RecoveryProfileRow {
  id: string;
  account_status: string | null;
}

/**
 * Nothing is sent to `contactEmail` when the request is filed. The caller chose that
 * address and is not signed in, so any mail that depends on whether `accountEmail`
 * names a live account would tell a stranger which addresses have accounts. Once a
 * specialist has checked the account and replies in the desk, the reply notification
 * goes to `contactEmail` with a link to this one conversation (the requester cannot
 * sign in), and the case is answered by a person only: it never returns to the
 * assistant, which acts with the account's tools.
 *
 * Returns once the request is stored. What it returns tells the owner about the request;
 * the caller runs it after answering, so the answer waits on nothing but the storing.
 */
export async function submitAccountRecoveryRequest(input: {
  accountEmail: string;
  contactEmail: string;
  lost: RecoveryLoss;
  details: string;
  request: Request;
}): Promise<(() => Promise<void>) | null> {
  const rows = await getNeonDb().query<RecoveryProfileRow>(
    `select id, account_status
       from public.profiles
      where lower(email) = lower($1)
      limit 1`,
    [input.accountEmail],
  );
  const profile = rows[0];
  if (!profile) return null;
  const decision = accountAccessDecision(profile.account_status);
  if (!decision.allowed && decision.reason === 'deleted') return null;

  const tellTheOwner = (ticketId: string | null) => async () => {
    const { emitIdentitySecurityEvent } = await import('@/lib/services/identity-events');
    await emitIdentitySecurityEvent(getNeonDb(), {
      userId: profile.id,
      event: 'recovery_requested',
      ...(ticketId ? { subjectRef: ticketId } : {}),
      request: input.request,
    });
  };

  if ((await readEnrolledAt(getNeonDb(), profile.id)) !== null) {
    return tellTheOwner(null);
  }

  const message = [
    `Lost: ${LOSS_COPY[input.lost]}`,
    `Account email: ${input.accountEmail}`,
    `Reply to: ${input.contactEmail}`,
    '',
    input.details,
  ].join('\n');

  // Whoever is signed in may be the one who took the account over, so the account is only
  // what the case is about. The conversation is the requester's, who cannot sign in and
  // reads replies through the emailed access link to it.
  const requester = createHash('sha256')
    .update(`${profile.id}\u0000${input.contactEmail}`)
    .digest('hex');
  const { ticketId } = await openCaseFromIntake(getNeonDb(), {
    owner: { ownerSessionKey: `recovery:${requester}`, ownerUserId: null },
    subjectUserId: profile.id,
    contactEmail: input.contactEmail,
    title: RECOVERY_TICKET_SUBJECT,
    message,
    escalationReason: 'recovery',
    category: 'account_access',
    idempotencyKey: createHash('sha256')
      .update(`${input.contactEmail}\u0000${input.lost}\u0000${input.details}`)
      .digest('hex'),
  });
  return tellTheOwner(ticketId);
}

export class RecoveryTicketError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecoveryTicketError';
  }
}

export async function completeAccountRecovery(input: {
  ticketId: string;
  staffUserId: string;
  action: RecoveryAction;
  email?: string;
  request: Request;
}): Promise<{ sessionsEnded: number }> {
  const found = await getRecoveryCase(input.ticketId);
  if (!found) throw new TicketNotFoundError();
  // A case filed before 0477 carries the recovery subject and the backfilled 'form' reason.
  const isRecovery =
    found.escalationReason === 'recovery' || found.subject === RECOVERY_TICKET_SUBJECT;
  if (!isRecovery || !found.userId) {
    throw new RecoveryTicketError('Only an account recovery request can restore access.');
  }
  if (!OPEN_TICKET_STATUSES.includes(found.status)) {
    throw new RecoveryTicketError('This recovery request is closed.');
  }
  const ticket = { id: found.id, userId: found.userId };
  if ((await readEnrolledAt(getNeonDb(), ticket.userId)) !== null) {
    throw new RecoveryTicketError(
      'This account has Advanced Account Security on. Support cannot restore access to it; the owner recovers with a recovery key.',
    );
  }

  const email = input.email?.trim().toLowerCase() ?? '';
  if (input.action === 'replace_email' && !email) {
    throw new RecoveryTicketError('Enter the new sign-in email address.');
  }

  // The record of what is about to happen is written first and must land: the change
  // below cannot be undone by support, and the session sweep after it can fail.
  await logSecurityEvent(
    {
      userId: input.staffUserId,
      eventType: 'admin_action',
      severity: 'critical',
      ipAddress: getClientIp(input.request),
      userAgent: input.request.headers.get('user-agent') ?? undefined,
      endpoint: new URL(input.request.url).pathname,
      details: {
        action: 'account_recovery_requested',
        ticketId: ticket.id,
        targetUserId: ticket.userId,
        recoveryAction: input.action,
      },
    },
    { required: true },
  );

  let sweep: Awaited<ReturnType<typeof revokeEveryOtherSession>>;
  let revocationComplete: boolean;
  try {
    const identity = getIdentityProvider();
    if (input.action === 'remove_second_factor') {
      await identity.removeSecondFactor(ticket.userId);
    } else {
      const existing = (await identity.getUser(ticket.userId))?.emailAddresses.find(
        (address) => address.emailAddress.toLowerCase() === email,
      );
      const added = existing ?? (await identity.addEmailAddress(ticket.userId, email));
      if (!existing) {
        const { emitIdentitySecurityEvent } = await import('@/lib/services/identity-events');
        await emitIdentitySecurityEvent(getNeonDb(), {
          userId: ticket.userId,
          event: 'email_changed',
          subjectRef: ticket.id,
          context: 'Support changed it while restoring access to the account.',
          detail: { source: 'support_recovery' },
        });
      }
      await identity.setPrimaryEmailAddress(ticket.userId, added.id);
      await getNeonDb().query(`update public.profiles set email = $2 where id = $1`, [
        ticket.userId,
        email,
      ]);
    }

    // Whatever was done, the emailed links to this conversation stop working: the
    // requester is answered next with a fresh link, never through an old one.
    if (found.conversationId) {
      const conversationId = found.conversationId;
      await getNeonDb().transaction(async (tx) => {
        await lockConversation(tx, conversationId);
        await bumpConversationAccessEpoch(tx, conversationId);
      });
    }

    sweep = await revokeEveryOtherSession(identity, ticket.userId, null);
    const intentRevoked = await finishIntentRevocation(sweep, ticket.userId);
    revocationComplete = sweep.failed.length === 0 && !sweep.incomplete && intentRevoked;
  } catch (error) {
    await recordAuditEvent({
      userId: input.staffUserId,
      eventType: 'account_recovery_completed',
      request: input.request,
      severity: 'critical',
      outcome: 'failure',
      detail: {
        resourceType: 'account',
        resourceId: ticket.userId,
        status: input.action,
        reason: `recovery ticket ${ticket.id} stopped before it finished`,
      },
    });
    throw error;
  }

  await recordAuditEvent({
    userId: input.staffUserId,
    eventType: 'account_recovery_completed',
    request: input.request,
    severity: 'critical',
    outcome: revocationComplete ? 'success' : 'failure',
    detail: {
      resourceType: 'account',
      resourceId: ticket.userId,
      status: input.action,
      reason: `recovery ticket ${ticket.id}; ${sweep.ended.length} sessions ended`,
    },
  });

  if (!revocationComplete) {
    throw new RecoveryTicketError(
      'Access was restored, but a signed-in device could not be signed out. Complete the recovery again to finish.',
    );
  }
  return { sessionsEnded: sweep.ended.length };
}
