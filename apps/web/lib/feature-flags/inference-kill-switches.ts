import 'server-only';

import { modelRegistry } from '@agiworkforce/model-registry';
import { MODEL_POLICY_UNAVAILABLE, type SwitchedOffSubjects } from '@agiworkforce/routing';
import type { ModelAccessDecision } from '@/lib/services/model-policy-evaluator';
import { logger } from '@/lib/logger';

import { readKillSwitchGate } from './capability-gate';
import {
  readMandatoryRestrictions,
  type MandatoryRestrictionRead,
  type MandatoryRestrictionSet,
} from './mandatory-restrictions';
import { withoutAdvisoryDimensions } from './advisory-flag-scope';
import { evaluateFlags, type FlagSubject } from './evaluate-flags';
import {
  UnreadableFlagDefinitionsError,
  getSubjectOverrides,
  heldFlagDefinitions,
} from './flag-store';
import {
  INFERENCE_KILL_SWITCH_PREFIXES,
  modelKillSwitchKey,
  providerKillSwitchKey,
  routeKillSwitchKey,
} from './kill-switches';

/**
 * What an operator has switched off for one subject, as plain lists so it
 * survives the serialised turn a durable run carries.
 */
export interface InferenceSwitchedOff {
  modelKeys: readonly string[];
  providers: readonly string[];
  routeIds: readonly string[];
  /** Mandatory restrictions by route dimension; absent on a turn serialised before them. */
  developers?: readonly string[];
  operators?: readonly string[];
  gateways?: readonly string[];
}

export type InferenceKillSwitchRead =
  { status: 'read'; switchedOff: InferenceSwitchedOff } | { status: 'unverifiable' };

/** What a caller says when it cannot tell what is switched off. */
export const KILL_SWITCHES_UNVERIFIABLE: ModelAccessDecision = Object.freeze({
  ...MODEL_POLICY_UNAVAILABLE,
  reason:
    'We could not confirm which models are available right now, so this request was stopped. Try again in a moment.',
});

const NOTHING_SWITCHED_OFF: InferenceSwitchedOff = Object.freeze({
  modelKeys: [],
  providers: [],
  routeIds: [],
});

const ROUTES: Readonly<Record<string, { provider: string }>> = modelRegistry.routes;
const MODEL_KEYS: readonly string[] = Object.keys(modelRegistry.models);
const ROUTE_IDS: readonly string[] = Object.keys(ROUTES);
const ROUTE_PROVIDERS: readonly string[] = [
  ...new Set(Object.values(ROUTES).map((route) => route.provider)),
];

/** Every id a model, provider or route switch may name: a switch on any other id is read by nothing. */
export const INFERENCE_SWITCH_SUBJECTS = {
  model: MODEL_KEYS,
  provider: ROUTE_PROVIDERS,
  route: ROUTE_IDS,
} as const;

function switchedOffWhere(isClosed: (key: string) => boolean): InferenceSwitchedOff {
  return {
    modelKeys: MODEL_KEYS.filter((modelKey) => isClosed(modelKillSwitchKey(modelKey))),
    providers: ROUTE_PROVIDERS.filter((provider) => isClosed(providerKillSwitchKey(provider))),
    routeIds: ROUTE_IDS.filter((routeId) => isClosed(routeKillSwitchKey(routeId))),
  };
}

function isInferenceSwitchKey(key: string): boolean {
  return INFERENCE_KILL_SWITCH_PREFIXES.some((prefix) => key.startsWith(prefix));
}

/**
 * The model, provider and route switches for one subject, read fail-closed.
 *
 * - The store answers: the subject's own evaluation, overrides included.
 * - It answers, but some stored switch rows cannot be trusted: those rows'
 *   subjects are closed and every other row is evaluated as usual, so one bad
 *   row never takes down more than it names.
 * - It does not answer, but this instance has read its definitions before:
 *   every subject a held switch names is closed, because the overrides that
 *   might reopen it for this subject cannot be read.
 * - It has never answered on this instance (a cold start): unverifiable, and
 *   the caller refuses, since no subject can be shown to be open.
 */
export async function readInferenceKillSwitches(
  subject: FlagSubject,
  nowMs: number = Date.now(),
  mandatory: () => Promise<MandatoryRestrictionRead> = readMandatoryRestrictions,
): Promise<InferenceKillSwitchRead> {
  const [switches, restrictions] = await Promise.all([
    readFlagSwitches(subject, nowMs),
    mandatory(),
  ]);
  if (switches.status === 'unverifiable' || restrictions.status === 'unverifiable') {
    return { status: 'unverifiable' };
  }
  return { status: 'read', switchedOff: withMandatory(switches.switchedOff, restrictions.set) };
}

/**
 * The flag switches plus every mandatory restriction, which no override can
 * reopen and no deploy rollback can remove (see `mandatory-restrictions.ts`).
 */
export function withMandatory(
  switchedOff: InferenceSwitchedOff,
  set: MandatoryRestrictionSet,
): InferenceSwitchedOff {
  const of = (kind: string) => set.subjects.filter((s) => s.kind === kind).map((s) => s.id);
  const union = (base: readonly string[] | undefined, extra: readonly string[]) => [
    ...new Set([...(base ?? []), ...extra]),
  ];
  return {
    modelKeys: union(switchedOff.modelKeys, of('model')),
    providers: [...switchedOff.providers],
    routeIds: union(switchedOff.routeIds, of('route')),
    developers: union(switchedOff.developers, of('developer')),
    operators: union(switchedOff.operators, of('operator')),
    gateways: union(switchedOff.gateways, of('gateway')),
  };
}

async function readFlagSwitches(
  subject: FlagSubject,
  nowMs: number,
): Promise<InferenceKillSwitchRead> {
  try {
    const gate = await readKillSwitchGate(subject, nowMs, { failClosed: true });
    return {
      status: 'read',
      switchedOff: {
        modelKeys: MODEL_KEYS.filter((modelKey) => !gate.modelAllowed(modelKey)),
        providers: ROUTE_PROVIDERS.filter((provider) => !gate.providerAllowed(provider)),
        routeIds: ROUTE_IDS.filter((routeId) => !gate.routeAllowed(routeId)),
      },
    };
  } catch (error) {
    if (error instanceof UnreadableFlagDefinitionsError) {
      const partial = await evaluateReadable(subject, error, nowMs).catch(() => null);
      if (partial) return { status: 'read', switchedOff: partial };
    }
    const held = heldFlagDefinitions(nowMs);
    if (!held) {
      logger.error(
        { error, userId: subject.userId, workspaceId: subject.workspaceId },
        '[kill-switches] inference switches unreadable on a cold instance; the call is refused',
      );
      return { status: 'unverifiable' };
    }
    const named = new Set(
      held
        .filter((definition) => definition.archivedAt === null)
        .map((definition) => definition.key)
        .filter(isInferenceSwitchKey),
    );
    logger.error(
      { error, userId: subject.userId, workspaceId: subject.workspaceId, closed: named.size },
      '[kill-switches] inference switches unreadable; every subject a switch names is closed',
    );
    return { status: 'read', switchedOff: switchedOffWhere((key) => named.has(key)) };
  }
}

async function evaluateReadable(
  subject: FlagSubject,
  unreadable: UnreadableFlagDefinitionsError,
  nowMs: number,
): Promise<InferenceSwitchedOff> {
  const definitions = unreadable.readable.filter((definition) =>
    isInferenceSwitchKey(definition.key),
  );
  const overrides = await getSubjectOverrides(
    subject.userId,
    subject.workspaceId,
    definitions.map((definition) => definition.key),
    { failClosed: true },
  );
  const evaluations = evaluateFlags(
    definitions,
    withoutAdvisoryDimensions(subject),
    overrides,
    nowMs,
  );
  const closed = new Set([
    ...unreadable.unreadableKeys.filter(isInferenceSwitchKey),
    ...Object.values(evaluations)
      .filter((evaluation) => !evaluation.enabled)
      .map((evaluation) => evaluation.key),
  ]);
  logger.error(
    { unreadableKeys: unreadable.unreadableKeys, userId: subject.userId },
    '[kill-switches] stored switch rows are unreadable; the subjects they name are closed',
  );
  return switchedOffWhere((key) => closed.has(key));
}

/**
 * A turn's switches judged again without I/O: what the turn read, plus every
 * switch closed for everyone in the definitions this instance holds now. A
 * global kill beats every override, so it needs no subject read.
 */
export function rereadInferenceKillSwitches(
  turn: InferenceSwitchedOff | undefined,
  nowMs: number = Date.now(),
): InferenceSwitchedOff {
  const killed = new Set(
    (heldFlagDefinitions(nowMs) ?? [])
      .filter(
        (definition) =>
          definition.archivedAt === null &&
          definition.killSwitch &&
          isInferenceSwitchKey(definition.key),
      )
      .map((definition) => definition.key),
  );
  const global =
    killed.size === 0 ? NOTHING_SWITCHED_OFF : switchedOffWhere((key) => killed.has(key));
  const base = turn ?? NOTHING_SWITCHED_OFF;
  return {
    modelKeys: [...new Set([...base.modelKeys, ...global.modelKeys])],
    providers: [...new Set([...base.providers, ...global.providers])],
    routeIds: [...new Set([...base.routeIds, ...global.routeIds])],
    ...(base.developers ? { developers: [...base.developers] } : {}),
    ...(base.operators ? { operators: [...base.operators] } : {}),
    ...(base.gateways ? { gateways: [...base.gateways] } : {}),
  };
}

export function switchedOffForRouting(switchedOff: InferenceSwitchedOff): SwitchedOffSubjects {
  return {
    modelKeys: new Set(switchedOff.modelKeys),
    providers: new Set(switchedOff.providers),
    routeIds: new Set(switchedOff.routeIds),
    developers: new Set(switchedOff.developers ?? []),
    operators: new Set(switchedOff.operators ?? []),
    gateways: new Set(switchedOff.gateways ?? []),
  };
}

export function isSwitchedOff(
  switchedOff: InferenceSwitchedOff,
  candidate: { modelKey: string; provider?: string | null; routeId?: string | null },
): boolean {
  if (switchedOff.modelKeys.includes(candidate.modelKey)) return true;
  if (candidate.routeId) {
    if (switchedOff.routeIds.includes(candidate.routeId)) return true;
    const routeProvider = ROUTES[candidate.routeId]?.provider;
    if (routeProvider && switchedOff.providers.includes(routeProvider)) return true;
  }
  return Boolean(candidate.provider && switchedOff.providers.includes(candidate.provider));
}
