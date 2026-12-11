import { evaluateFlags, type FlagEvaluation, type FlagSubject } from './evaluate-flags';
import type { FlagDefinition, FlagDefinitionInput, FlagOverride } from './flag-definition';
import { EXPERIMENT_FLAG_PREFIX } from './experiments';
import { isFlagOwnedByAnotherControl } from './flag-ownership';

/**
 * The two advisory dimensions (D-2026-12-08-14) come from request headers, so the caller sets
 * them. They may steer only what a wrong or forged value cannot hurt: experiments, whose
 * assignment is analysis and never access, and flags in the `ui.` namespace, which change what
 * is drawn and nothing the server decides. Every other key (billing, routing, rollout, the kill
 * switches, `guest.*`, `prompt.*`, anything a team names later) is denied by default: a rule
 * there that names a device class or an operating system matches nobody, whatever was stored,
 * and cannot be saved. A new family is allowed here by a code change, not by a name that was
 * not on a blacklist.
 */
export const UI_FLAG_PREFIX = 'ui.';

const ADVISORY_TARGETABLE_PREFIXES = [EXPERIMENT_FLAG_PREFIX, UI_FLAG_PREFIX] as const;

export function mayCarryAdvisoryConditions(key: string): boolean {
  return (
    !isFlagOwnedByAnotherControl(key) &&
    ADVISORY_TARGETABLE_PREFIXES.some((prefix) => key.startsWith(prefix))
  );
}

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
  return !mayCarryAdvisoryConditions(definition.key) && namesAdvisoryDimension(definition)
    ? 'Device class and operating system come from the request and can be set by the caller, so they may steer only an experiment or a ui.* flag, never anything that decides access, billing, routing or a kill switch.'
    : null;
}

/** `evaluateFlags`, with the advisory dimensions withheld from every flag that may not carry them. */
export function evaluateFlagsWithAdvisoryScope(
  definitions: readonly FlagDefinition[],
  subject: FlagSubject,
  overrides: readonly FlagOverride[],
  nowMs: number,
): Record<string, FlagEvaluation> {
  const hasAdvisory = subject.deviceClass != null || subject.os != null;
  if (!hasAdvisory) return evaluateFlags(definitions, subject, overrides, nowMs);
  const protectedDefinitions = definitions.filter(
    (definition) => !mayCarryAdvisoryConditions(definition.key),
  );
  const ordinaryDefinitions = definitions.filter((definition) =>
    mayCarryAdvisoryConditions(definition.key),
  );
  return {
    ...evaluateFlags(ordinaryDefinitions, subject, overrides, nowMs),
    ...evaluateFlags(protectedDefinitions, withoutAdvisoryDimensions(subject), overrides, nowMs),
  };
}
