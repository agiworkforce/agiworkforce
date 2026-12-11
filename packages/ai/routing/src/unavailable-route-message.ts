import type { AutoModelRefusal, UnavailableAutoRoute } from './auto';

/**
 * Words for the capabilities a refusal can name. A capability not listed here
 * is spelled out from its camelCase identifier.
 */
const CAPABILITY_WORDS: Readonly<Record<string, string>> = {
  computerUse: 'computer use',
  functionCalling: 'tool use',
  imageInput: 'image input',
  imageOutput: 'image generation',
  reasoning: 'step-by-step reasoning',
  streaming: 'streaming',
  toolDiscovery: 'tool discovery',
  webSearch: 'web search',
};

function capabilityWords(capability: string): string {
  return (
    CAPABILITY_WORDS[capability] ?? capability.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
  );
}

type Block =
  | { kind: 'capability'; missing: readonly string[] }
  | { kind: 'workspace_policy' }
  | { kind: 'unknown' };

/**
 * What actually stopped the request, judged per refused model. A model that
 * lacks a capability the request needs could never have answered, whatever
 * else refused its routes. So a capability is named when every refused model
 * lacked one (the ones they all lacked, if any). Workspace policy is named only
 * when it refused every route of a model that had every capability. Otherwise
 * nothing is guessed.
 */
function blockOf(refusals: readonly AutoModelRefusal[]): Block {
  if (refusals.length === 0) return { kind: 'unknown' };
  const capable = refusals.filter((refusal) => refusal.missingCapabilities.length === 0);
  if (capable.length === 0) {
    const [first, ...rest] = refusals.map((refusal) => refusal.missingCapabilities);
    const shared = first!.filter((capability) =>
      rest.every((missing) => missing.includes(capability)),
    );
    const named =
      shared.length > 0 ? shared : [...new Set(refusals.flatMap((r) => r.missingCapabilities))];
    return { kind: 'capability', missing: named.map(capabilityWords) };
  }
  if (capable.some((refusal) => refusal.refusedByWorkspacePolicy)) {
    return { kind: 'workspace_policy' };
  }
  return { kind: 'unknown' };
}

/**
 * The sentence a person sees when routing finds no model.
 *
 * `reasons` on an unavailable decision are operator diagnostics: they name
 * catalog ids, slots and routes, and belong in logs. A surface shows this
 * instead, which says what is missing in plain words and never names a model id.
 */
export function describeUnavailableAutoRoute(
  decision: Pick<UnavailableAutoRoute, 'code' | 'refusals'>,
): string {
  switch (decision.code) {
    case 'unknown_selection':
      return 'That model is not offered. Choose another model or Auto.';
    case 'explicit_model_ineligible':
    case 'explicit_route_ineligible':
      return 'The model you chose is not available for this account. Choose another model or Auto.';
    case 'model_not_available_in_region':
      return 'The model you chose is not available in your data region. Choose another model or Auto.';
    case 'trust_mode_not_permitted':
      return 'This model cannot be used in the current privacy mode.';
    case 'unknown_task':
    case 'unknown_runtime_profile':
    case 'runtime_profile_unavailable':
    case 'runtime_profile_mismatch':
      return 'This app cannot route that request. Update the app and try again.';
    case 'mandatory_capability_unavailable':
      return 'No model available to your account supports everything this request needs. Choose another model, or remove an attachment and try again.';
    case 'no_eligible_route': {
      const block = blockOf(decision.refusals ?? []);
      if (block.kind === 'capability') {
        return `No model available to your account supports ${block.missing.join(', ')} for this request right now.`;
      }
      if (block.kind === 'workspace_policy') {
        return 'Your workspace policy does not allow a model that can answer this request. Ask a workspace admin, or choose another model.';
      }
      return 'No model available to your account can answer this request right now. Try again shortly or choose another model.';
    }
  }
}
