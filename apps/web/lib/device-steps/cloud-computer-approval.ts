import {
  CLOUD_COMPUTER_ACTION_CLASSES,
  type CloudComputerActionClass,
} from '@agiworkforce/cloud-contracts';

/**
 * The class each approved cloud-computer step asked as, read from the server's
 * own checkpoint, never from the client. The executor runs an approved step
 * only while the page still reads as that class, so an approval binds what the
 * step acts on, not just its coordinates. Every resume of an approval builds
 * this the same way: /approve, a schedule approval and a Slack approval.
 */
export function cloudComputerActionsFor(
  pending: readonly { id: string; cloudComputerAction?: unknown }[],
  approvals: readonly { toolCallId: string; decision: string }[],
): { cloudComputerActions?: Record<string, CloudComputerActionClass> } {
  const approved = new Set(
    approvals
      .filter((approval) => approval.decision === 'approved')
      .map((approval) => approval.toolCallId),
  );
  const actions: Record<string, CloudComputerActionClass> = {};
  for (const call of pending) {
    const action = call.cloudComputerAction;
    if (
      approved.has(call.id) &&
      typeof action === 'string' &&
      (CLOUD_COMPUTER_ACTION_CLASSES as readonly string[]).includes(action)
    ) {
      actions[call.id] = action as CloudComputerActionClass;
    }
  }
  return Object.keys(actions).length > 0 ? { cloudComputerActions: actions } : {};
}
