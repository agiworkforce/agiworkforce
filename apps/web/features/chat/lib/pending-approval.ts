import { settledActivityStatus, type DeviceWaitOver } from '@agiworkforce/unified-chat';
import type { Message } from '@shared/stores/web-chat-store';

type ApprovalMessage = Pick<Message, 'role'> & {
  metadata?: Pick<NonNullable<Message['metadata']>, 'cloudApproval' | 'tools'>;
};

type WaitingMessage = ApprovalMessage & {
  metadata?: Pick<NonNullable<Message['metadata']>, 'agentActivity' | 'finishReason'>;
};

type MessageTool = NonNullable<NonNullable<Message['metadata']>['tools']>[number];

export function isAwaitingToolApproval(tool: MessageTool): boolean {
  return (
    tool.status === 'awaiting_approval' &&
    tool.requiresApproval === true &&
    Boolean(tool.toolCallId) &&
    tool.approved === undefined
  );
}

function pendingApprovalsIn(message: ApprovalMessage): number {
  if (message.role !== 'assistant') return 0;
  const projection = message.metadata?.cloudApproval;
  if (projection) return projection.calls.filter((call) => !call.approvalDecision).length;
  return (message.metadata?.tools ?? []).filter(isAwaitingToolApproval).length;
}

export function hasPendingMessageApproval(message: ApprovalMessage): boolean {
  return pendingApprovalsIn(message) > 0;
}

/** A device has a step of the turn, so the turn goes on however the reply was left. */
export function turnWaitsForDevice(message: WaitingMessage): boolean {
  const activity = message.metadata?.agentActivity;
  return (
    message.role === 'assistant' &&
    message.metadata?.finishReason !== 'stopped' &&
    activity !== undefined &&
    settledActivityStatus(activity) === 'awaiting-device'
  );
}

/** When the server lets go of the steps a reply waits for, or null when it waits for none. */
export function deviceWaitExpiresAtMs(message: WaitingMessage): number | null {
  if (!turnWaitsForDevice(message)) return null;
  const times = (message.metadata?.agentActivity?.entries ?? []).flatMap((entry) =>
    entry.kind === 'tool' && entry.status === 'awaiting-device' && entry.deviceStep
      ? [entry.deviceStep.expiresAtMs]
      : [],
  );
  return times.length > 0 ? Math.min(...times) : null;
}

/**
 * Why a reply that was left at a device's step waits no longer, or null while it
 * does. A reply whose run is followed hears its end from the run itself.
 */
export function deviceWaitOver(
  message: WaitingMessage & { isStreaming?: boolean | undefined },
  { expired, superseded }: { expired: boolean; superseded: boolean },
): DeviceWaitOver | null {
  if (message.isStreaming || !turnWaitsForDevice(message)) return null;
  if (expired) return 'expired';
  return superseded ? 'superseded' : null;
}

/** The turn stopped for an approval, a question or a device, and is not over. */
export function turnWaitsToGoOn(message: WaitingMessage): boolean {
  return (
    hasPendingMessageApproval(message) ||
    turnWaitsForDevice(message) ||
    (message.role === 'assistant' &&
      (message.metadata?.tools ?? []).some((tool) => tool.status === 'awaiting_input'))
  );
}

export function hasPendingApproval(messages: readonly Message[]): boolean {
  return messages.some(hasPendingMessageApproval);
}

export function countPendingApprovals(
  messagesByConversation: Readonly<Record<string, readonly Message[]>>,
): number {
  let count = 0;
  for (const messages of Object.values(messagesByConversation)) {
    for (const message of messages) count += pendingApprovalsIn(message);
  }
  return count;
}
