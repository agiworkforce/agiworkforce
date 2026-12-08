import { evaluateFlags, type FlagEvaluation, type FlagSubject } from './evaluate-flags';
import type { FlagDefinition, FlagDefinitionInput, FlagOverride } from './flag-definition';
import { isFlagOwnedByAnotherControl } from './flag-ownership';

/**
 * The two advisory dimensions (D-2026-12-08-14) steer ordinary rollouts and experiments. The
 * caller sets the headers they come from, so a flag another control owns (billing, platform
 * levers, routing, rollout, capability, model, provider and route kill switches, the tenant
 * lockdown) never sees them: a rule there that names a device class or an operating system
 * matches nobody, whatever was stored.
 */
export function withoutAdvisoryDimensions(subject: FlagSubject): FlagSubject {
  return { ...subject, deviceClass: null, os: null };
}

export function namesAdvisoryDimension(definition: Pick<FlagDefinitionInput, 'rules'>): boolean {
  return definition.rules.some(
    (rule) =>
      (rule.conditions.deviceClasses?.length ?? 0) > 0 ||
      (rule.conditions.operatingSystems?.length ?? 0) > 0,
  );
}

/** Why a flag may not be saved with an advisory condition, or null when it may. */
export function advisoryTargetingRefusal(
  definition: Pick<FlagDefinitionInput, 'key' | 'rules'>,
): string | null {
  return isFlagOwnedByAnotherControl(definition.key) && namesAdvisoryDimension(definition)
    ? 'Device class and operating system come from the request and can be set by the caller, so they cannot decide a flag that controls billing, routing, rollout, capabilities or a kill switch.'
    : null;
}

/** `evaluateFlags`, with the advisory dimensions withheld from every flag another control owns. */
export function evaluateFlagsWithAdvisoryScope(
  definitions: readonly FlagDefinition[],
  subject: FlagSubject,
  overrides: readonly FlagOverride[],
  nowMs: number,
): Record<string, FlagEvaluation> {
  const hasAdvisory = subject.deviceClass != null || subject.os != null;
  if (!hasAdvisory) return evaluateFlags(definitions, subject, overrides, nowMs);
  const protectedDefinitions = definitions.filter((definition) =>
    isFlagOwnedByAnotherControl(definition.key),
  );
  const ordinaryDefinitions = definitions.filter(
    (definition) => !isFlagOwnedByAnotherControl(definition.key),
  );
  return {
    ...evaluateFlags(ordinaryDefinitions, subject, overrides, nowMs),
    ...evaluateFlags(protectedDefinitions, withoutAdvisoryDimensions(subject), overrides, nowMs),
  };
}
