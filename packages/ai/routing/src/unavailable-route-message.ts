import type { UnavailableAutoRoute } from './auto';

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

const MISSING_CAPABILITY_PATTERNS: readonly RegExp[] = [
  /lacks intrinsic capability (\w+)/,
  /feature (\w+) is (?:unwired|undeclared)/,
];

function capabilityWords(capability: string): string {
  return (
    CAPABILITY_WORDS[capability] ?? capability.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
  );
}

function missingCapabilities(reasons: readonly string[]): string[] {
  const missing = new Set<string>();
  for (const reason of reasons) {
    for (const pattern of MISSING_CAPABILITY_PATTERNS) {
      const capability = pattern.exec(reason)?.[1];
      if (capability) missing.add(capabilityWords(capability));
    }
  }
  return [...missing];
}

/**
 * The sentence a person sees when routing finds no model.
 *
 * `reasons` on an unavailable decision are operator diagnostics: they name
 * catalog ids, slots and routes, and belong in logs. A surface shows this
 * instead, which says what is missing in plain words and never names a model id.
 */
export function describeUnavailableAutoRoute(
  decision: Pick<UnavailableAutoRoute, 'code' | 'reasons'>,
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
    case 'no_eligible_route': {
      const missing = missingCapabilities(decision.reasons);
      if (missing.length > 0) {
        return `No model available to your account supports ${missing.join(', ')} for this request right now.`;
      }
      return 'No model available to your account can answer this request right now. Try again shortly.';
    }
  }
}
