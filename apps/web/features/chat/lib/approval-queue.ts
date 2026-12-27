import type { Message } from '@shared/stores/web-chat-store';

export interface ApprovalPosition {
  position: number;
  count: number;
}

/** Where a request stands among all the requests its turn made, answered ones included. */
export function approvalPosition(
  message: Pick<Message, 'metadata'> | undefined,
  waitingInTurn: number,
): ApprovalPosition {
  const projected = message?.metadata?.cloudApproval?.calls;
  const count = projected
    ? projected.length
    : (message?.metadata?.tools ?? []).filter(
        (tool) => tool.requiresApproval === true && tool.status === 'awaiting_approval',
      ).length;
  const total = Math.max(count, waitingInTurn);
  return { position: total - waitingInTurn + 1, count: total };
}

export function isHighRiskApproval(
  message: Pick<Message, 'metadata'> | undefined,
  toolCallId: string,
): boolean {
  return (message?.metadata?.agentActivity?.entries ?? []).some(
    (entry) =>
      entry.kind === 'tool' &&
      entry.toolCallId === toolCallId &&
      entry.approval?.riskLevel === 'high',
  );
}
