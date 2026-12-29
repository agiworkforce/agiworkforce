import {
  CLOUD_COMPUTER_ACTION_CLASSES,
  type CloudComputerActionClass,
} from '@agiworkforce/cloud-contracts';

/** The longest page origin a checkpoint keeps; a longer one clears nothing and asks again. */
export const CLOUD_COMPUTER_SITE_MAX_LENGTH = 512;

/**
 * The class each approved cloud-computer step asked as, read from the server's
 * own checkpoint, never from the client. The executor runs an approved step
 * only while the page still reads as that class, so an approval binds what the
 * step acts on, not just its coordinates. Every resume of an approval builds
 * this the same way: /approve, a schedule approval and a Slack approval. The
 * site of an approved typing step comes back the same way, so typing there does
 * not ask again in the run.
 */
export function cloudComputerActionsFor(
  pending: readonly { id: string; cloudComputerAction?: unknown; cloudComputerSite?: unknown }[],
  approvals: readonly { toolCallId: string; decision: string }[],
): {
  cloudComputerActions?: Record<string, CloudComputerActionClass>;
  cloudComputerSites?: Record<string, string>;
} {
  const approved = new Set(
    approvals
      .filter((approval) => approval.decision === 'approved')
      .map((approval) => approval.toolCallId),
  );
  const actions: Record<string, CloudComputerActionClass> = {};
  const sites: Record<string, string> = {};
  for (const call of pending) {
    const action = call.cloudComputerAction;
    if (
      approved.has(call.id) &&
      typeof action === 'string' &&
      (CLOUD_COMPUTER_ACTION_CLASSES as readonly string[]).includes(action)
    ) {
      actions[call.id] = action as CloudComputerActionClass;
    }
    if (approved.has(call.id) && typeof call.cloudComputerSite === 'string') {
      sites[call.id] = call.cloudComputerSite;
    }
  }
  return {
    ...(Object.keys(actions).length > 0 ? { cloudComputerActions: actions } : {}),
    ...(Object.keys(sites).length > 0 ? { cloudComputerSites: sites } : {}),
  };
}
