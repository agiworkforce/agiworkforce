import { resolveAutoRoute, type AutoRoutingRequest } from '@agiworkforce/routing';
import { formatUsageResetIn } from '@agiworkforce/types';

function answers(request: AutoRoutingRequest): boolean {
  return resolveAutoRoute(request).status === 'selected';
}

/** What the workspace asks of a model, when that and nothing else leaves this request without one. */
function workspaceRequirement(request: AutoRoutingRequest): 'no_data_kept' | 'allowed' | null {
  if (request.zeroDataRetentionOnly && answers({ ...request, zeroDataRetentionOnly: false })) {
    return 'no_data_kept';
  }
  return request.organizationPolicy && answers({ ...request, organizationPolicy: null })
    ? 'allowed'
    : null;
}

export function autoNeedsProprietaryShare(request: AutoRoutingRequest): boolean {
  if (!request.admittedModelKeys) return false;
  const { admittedModelKeys: _admittedModelKeys, ...withShare } = request;
  return answers(withShare);
}

/**
 * Why Auto has no answer, when a rule other than the plan is the reason, and what helps. Each rule is
 * tried alone: the one without which the same request has an answer is named. Null when none is.
 */
export function describeAutoRefusal(
  request: AutoRoutingRequest,
  shareResetsAt: string | null,
): string | null {
  const requirement = workspaceRequirement(request);
  if (autoNeedsProprietaryShare(request)) {
    const reset = formatUsageResetIn(shareResetsAt);
    const when = reset ? ` It ${reset.charAt(0).toLowerCase()}${reset.slice(1)}.` : '';
    const nothingElse =
      requirement === 'no_data_kept'
        ? 'Your workspace requires models that keep no data, and none of the others does.'
        : requirement === 'allowed'
          ? 'Your workspace does not allow any of the others.'
          : 'None of the others can answer this message.';
    return `You've used this week's share for proprietary models.${when} ${nothingElse} You can pick a proprietary model yourself if usage credits are turned on.`;
  }
  if (requirement === 'no_data_kept') {
    return 'Your workspace requires models that keep no data, and Auto has none that can answer this message. A workspace admin can change this in the workspace policy.';
  }
  if (requirement === 'allowed') {
    return 'Your workspace does not allow any model that Auto could answer this message with. A workspace admin can change this in the workspace policy.';
  }
  return null;
}
