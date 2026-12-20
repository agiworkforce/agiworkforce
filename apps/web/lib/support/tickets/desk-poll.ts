import type { SupportDeskCaseDetail } from '@agiworkforce/cloud-contracts/support';

/**
 * What a poll of an open case returns: the thread rows after the cursor and the case's
 * version and last change, so the desk re-reads the whole case only when it moved.
 */
export interface DeskCasePoll {
  ticketId: string;
  version: number;
  updatedAt: string;
  conversation: SupportDeskCaseDetail['conversation'];
  messages: SupportDeskCaseDetail['messages'];
  nextAfter: number;
}
