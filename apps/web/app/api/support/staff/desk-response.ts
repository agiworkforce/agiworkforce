import 'server-only';

import type { SupportDeskMutationResponse } from '@agiworkforce/cloud-contracts/support';

import type { StaffAuthResult } from '@/lib/auth-guards';
import { getNeonDb } from '@/lib/server/neon-db';
import { CaseNotFoundError, type CaseMutationResult } from '@/lib/support/tickets/case-service';
import { readDeskCase, readDeskConversation } from '@/lib/support/tickets/desk-store';

import { deskViewerOf } from './desk-http';

/** The case as it stands after a write, with the thread rows the write added. */
export async function mutationResponse(
  ticketId: string,
  auth: StaffAuthResult,
  result: CaseMutationResult,
): Promise<SupportDeskMutationResponse> {
  const db = getNeonDb();
  const viewer = deskViewerOf(auth);
  const deskCase = await readDeskCase(db, ticketId, viewer.canSeeAccount);
  if (!deskCase) throw new CaseNotFoundError();
  const conversation = await readDeskConversation(db, deskCase.conversationId);
  if (!conversation) throw new CaseNotFoundError();
  const lastSeq = result.messages.reduce((max, message) => Math.max(max, message.seq), 0);
  return {
    case: deskCase,
    conversation,
    messages: result.messages,
    nextAfter: lastSeq,
    replayed: result.replayed,
  };
}
