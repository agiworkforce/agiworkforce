import 'server-only';

import { createHash } from 'node:crypto';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type {
  SupportCaseCategory,
  SupportDiagnostics,
  SupportEscalationReason,
  SupportProductSurface,
  SupportResponseCommitment,
  SupportUnprovenVia,
} from '@agiworkforce/cloud-contracts/support';

import { sliceWholeCodePoints } from '@/lib/server/chat-file-preparation/text-stream';
import { appendCustomerMessage, createConversation } from '@/lib/support/conversation';
import { redactReportText } from '@/lib/support/handoff/transcript';
import { productSurfaceOfDiagnostics } from '@/lib/support/product-surface';

import { openOrReopenCase } from './case-service';

/**
 * Cases that start from a form rather than the messenger (a usage discrepancy, an
 * access recovery request, an account appeal, feedback a specialist turns into a case)
 * still live on the conversation spine: the form's text becomes the conversation's
 * first customer message and the case opens on it, so the desk, the messenger and the
 * emails treat every case alike.
 */

export interface CaseIntake {
  /**
   * Who owns the conversation: the result of resolveConversationRequester for a
   * request, or `{ ownerSessionKey: accountId, ownerUserId: accountId }` for a known
   * account with no request of its own (a specialist opening a case from feedback),
   * which is the key a signed-in request for that account resolves to.
   */
  owner: { ownerSessionKey: string; ownerUserId: string | null };
  /** The account the case is about when the owner is not signed in to it. */
  subjectUserId?: string | null;
  /** Set when nobody signed in filled in the form, whoever the conversation belongs to. */
  via?: SupportUnprovenVia | null;
  contactEmail?: string | null;
  title: string;
  message: string;
  escalationReason: SupportEscalationReason;
  category: SupportCaseCategory;
  productSurface?: SupportProductSurface | null;
  diagnostics?: SupportDiagnostics | null;
  /**
   * Stable for one submission (a form's own idempotency key, or the content it
   * reports), so a retried submit is the same conversation and the same message.
   */
  idempotencyKey: string;
}

export interface OpenedIntakeCase {
  ticketId: string;
  conversationId: string;
  reference: string;
  created: boolean;
  commitment: SupportResponseCommitment | null;
}

/** A form's text as a case keeps it: secrets redacted, and cut with a mark where it was cut. */
export function clampCaseText(value: string, limit: number): string {
  const redacted = redactReportText(value.trim());
  return redacted.length <= limit
    ? redacted
    : `${sliceWholeCodePoints(redacted, limit)}… [truncated]`;
}

function clientId(kind: string, owner: string, key: string): string {
  return createHash('sha256')
    .update(`${kind}\u0000${owner}\u0000${key}`)
    .digest('hex')
    .slice(0, 40);
}

export function openCaseFromIntake(
  db: Pick<DatabaseAdapter, 'transaction'>,
  intake: CaseIntake,
): Promise<OpenedIntakeCase> {
  return db.transaction((tx) => openCaseFromIntakeIn(tx, intake));
}

/** The same, inside a transaction the caller holds, so its own row commits with the case. */
export async function openCaseFromIntakeIn(
  tx: DatabaseAdapter,
  intake: CaseIntake,
): Promise<OpenedIntakeCase> {
  const title = redactReportText(intake.title);
  const { conversationId } = await createConversation(tx, {
    ownerSessionKey: intake.owner.ownerSessionKey,
    ownerUserId: intake.owner.ownerUserId,
    clientConversationId: clientId(
      'conversation',
      intake.owner.ownerSessionKey,
      intake.idempotencyKey,
    ),
    surface: 'app',
    productSurface: intake.productSurface ?? productSurfaceOfDiagnostics(intake.diagnostics),
    pagePath: null,
    title,
    contactEmail: intake.contactEmail ?? null,
  });
  await appendCustomerMessage(tx, {
    conversationId,
    ownerSessionKey: intake.owner.ownerSessionKey,
    clientMessageId: clientId('message', intake.owner.ownerSessionKey, intake.idempotencyKey),
    body: redactReportText(intake.message),
    via: intake.via ?? null,
  });
  const opened = await openOrReopenCase(tx, {
    conversationId,
    escalationReason: intake.escalationReason,
    category: intake.category,
    subjectUserId: intake.subjectUserId ?? null,
    diagnostics: intake.diagnostics ?? null,
    handover: {
      issue: title,
      findings: [],
      stepsTried: [],
      actionsTaken: [],
      references: {},
    },
    actor: { kind: 'customer', userId: intake.owner.ownerUserId, via: intake.via ?? null },
  });
  return {
    ticketId: opened.ticketId,
    conversationId,
    reference: opened.reference,
    created: opened.created,
    commitment: opened.commitment,
  };
}
