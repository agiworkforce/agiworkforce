import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  buildRoutingDecisionTrace,
  explainRouteAdmission,
  resolveAutoRoute,
  resolveRouteReliabilityConfig,
  type AutoRoutingRequest,
  type RouteHealthSnapshot,
  type RoutingDecisionTrace,
} from '@agiworkforce/routing';
import { SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER } from '@agiworkforce/types';

import { createError } from '@/lib/errors';
import type { FlagDefinition } from '@/lib/feature-flags/flag-definition';
import {
  buildFlagSubject,
  evaluateFlagsForSubject,
} from '@/lib/feature-flags/flag-evaluation-service';
import {
  getFlagDefinition,
  insertFlagDefinition,
  listFlagDefinitions,
  restoreFlagDefinition,
  updateFlagDefinition,
} from '@/lib/feature-flags/flag-store';
import {
  ROUTE_OVERRIDE_FLAG_PREFIX,
  ROUTE_OVERRIDE_STAGE_OFF,
  parseRouteOverrideLabel,
  routeChangePhrase,
  routeOverrideFlagKey,
  routeOverrideLabel,
  stageNeedsHealthGate,
  stageWidth,
  type RouteOverrideStage,
} from '@/lib/feature-flags/route-override-key';
import { routingFlagInputs } from '@/lib/feature-flags/routing-flags';
import {
  readLastAuditedChanges,
  resolveActorLabels,
  type AuditViewer,
  type LastAuditedChange,
} from '@/lib/server/audit-last-change';
import { managedCloudDataRegion } from '@/lib/server/data-region';
import { getNeonDb } from '@/lib/server/neon-db';
import { readSetting } from '@/lib/server/settings-registry';
import { AUDIT_DETAIL_ARRAY_LIMIT } from '@/lib/audit-detail-limits';
import { recordAuditEvent, sanitizeAuditDetail } from '@/lib/security-audit';
import { getRouteHealthSnapshot } from '@/lib/services/free-lane/runtime-state-service';

import {
  readRouteOverrideState,
  routeOverrideDefinition,
  switchableModelKeys,
  switchableRoutes,
} from './route-overrides';
import { buildManagedCloudRoutingRequest } from './routing-request';

const FLAG_CHANGED_EVENT = 'feature_flag_changed';
const ROUTE_OVERRIDE_RESOURCE = 'route_override';
export const ROUTE_PROPOSAL_ACTION = 'routing_route_proposed';
const BASELINE_TASK = 'general' as const;
/** The widest individual plan: the compiled route is judged where every model is granted. */
const BASELINE_TIER: string =
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.at(-1) ?? SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER[0];

/**
 * How far a route may trail the compiled route before a stage past the cohort is
 * refused. The numbers are registry settings (D-2026-12-08-11), changed only by the
 * CEO, who is also the only one who applies a route; the sample minimum and
 * reliability floor come from the route health config.
 */
export interface RouteHealthGate {
  maxSuccessRateDrop: number;
  maxErrorRateRise: number;
  maxTtftP95Ratio: number;
}

export async function readRouteHealthGate(): Promise<RouteHealthGate> {
  const [maxSuccessRateDrop, maxErrorRateRise, maxTtftP95Ratio] = await Promise.all([
    readSetting('route_health_max_success_rate_drop'),
    readSetting('route_health_max_error_rate_rise'),
    readSetting('route_health_max_ttft_p95_ratio'),
  ]);
  return { maxSuccessRateDrop, maxErrorRateRise, maxTtftP95Ratio };
}

export interface RouteOverrideActor {
  userId: string;
  actorRole: string;
  request: Request;
}

export interface RouteHealthReading {
  available: boolean;
  sampleCount: number;
  successRate: number | null;
  serverErrorRate: number | null;
  timeoutRate: number | null;
  ttftP95Ms: number | null;
}

export interface RouteOverrideRouteView {
  routeId: string;
  provider: string;
  compiled: boolean;
  health: RouteHealthReading | null;
}

export interface RouteProposalView {
  label: string;
  actorLabel: string | null;
  at: string;
  /** Proposed after the last applied change and not yet what is served. */
  pending: boolean;
}

export interface RouteOverrideView {
  modelKey: string;
  flagKey: string;
  compiledRouteId: string | null;
  provider: string | null;
  stage: RouteOverrideStage;
  label: string;
  cohortAccountCount: number;
  /** Only the routes the compiled catalogue admits for managed traffic. */
  routes: RouteOverrideRouteView[];
  healthReadable: boolean;
  lastChange: LastAuditedChange | null;
  rollbackTo: string | null;
  /** The provider the rollback confirmation names. */
  rollbackProvider: string | null;
  proposal: RouteProposalView | null;
}

function baselineRequest(modelKey: string): AutoRoutingRequest {
  return buildManagedCloudRoutingRequest({
    selection: modelKey,
    subscriptionTier: BASELINE_TIER,
    taskType: BASELINE_TASK,
    homeRegion: managedCloudDataRegion(),
  });
}

function admittedRoutes(modelKey: string) {
  const request = baselineRequest(modelKey);
  return switchableRoutes(modelKey).filter(
    (route) => explainRouteAdmission(route.routeId, request).length === 0,
  );
}

function compiledRouteId(modelKey: string): string | null {
  const decision = resolveAutoRoute(baselineRequest(modelKey));
  return decision.status === 'selected' ? decision.routeId : null;
}

function toReading(snapshot: RouteHealthSnapshot | undefined): RouteHealthReading {
  return {
    available: snapshot?.available ?? true,
    sampleCount: snapshot?.sampleCount ?? 0,
    successRate: snapshot?.successRate ?? null,
    serverErrorRate: snapshot?.serverErrorRate ?? null,
    timeoutRate: snapshot?.timeoutRate ?? null,
    ttftP95Ms: snapshot?.ttftP95Ms ?? null,
  };
}

async function readHealth(
  routeIds: readonly string[],
  nowMs: number,
): Promise<Readonly<Record<string, RouteHealthReading>> | null> {
  try {
    const snapshots = await getRouteHealthSnapshot(routeIds, nowMs);
    return Object.fromEntries(routeIds.map((routeId) => [routeId, toReading(snapshots[routeId])]));
  } catch {
    return null;
  }
}

const percent = (rate: number) => `${(rate * 100).toFixed(1)}%`;

/**
 * Why the target route may not reach more people than the cohort yet, or null.
 * The compiled route is the incumbent: a target that is the compiled route has
 * nothing to be compared with.
 */
export function routeHealthGateRefusal(
  target: RouteHealthReading,
  incumbent: RouteHealthReading | null,
  gate: RouteHealthGate,
  config = resolveRouteReliabilityConfig(),
): string | null {
  if (!target.available) return 'The route is cooling down after failures, so it cannot widen.';
  if (target.sampleCount < config.minSamples) {
    return `The route has ${target.sampleCount} of the ${config.minSamples} recent requests the health gate needs. Keep it on the cohort until it has served them.`;
  }
  const targetSuccess = target.successRate ?? 0;
  if (!incumbent || incumbent.sampleCount < config.minSamples) {
    return targetSuccess < config.reliabilityFloor
      ? `The route succeeds on ${percent(targetSuccess)} of requests, below the ${percent(config.reliabilityFloor)} floor.`
      : null;
  }
  const incumbentSuccess = incumbent.successRate ?? 0;
  if (targetSuccess < incumbentSuccess - gate.maxSuccessRateDrop) {
    return `The route succeeds on ${percent(targetSuccess)} of requests against ${percent(incumbentSuccess)} on the compiled route.`;
  }
  const rises: Array<[string, number | null, number | null]> = [
    ['server errors', target.serverErrorRate, incumbent.serverErrorRate],
    ['timeouts', target.timeoutRate, incumbent.timeoutRate],
  ];
  for (const [name, mine, theirs] of rises) {
    if (mine !== null && mine > (theirs ?? 0) + gate.maxErrorRateRise) {
      return `The route has ${percent(mine)} ${name} against ${percent(theirs ?? 0)} on the compiled route.`;
    }
  }
  if (
    target.ttftP95Ms !== null &&
    incumbent.ttftP95Ms !== null &&
    target.ttftP95Ms > incumbent.ttftP95Ms * gate.maxTtftP95Ratio
  ) {
    return `The route's slowest first tokens take ${Math.round(target.ttftP95Ms)} ms against ${Math.round(incumbent.ttftP95Ms)} ms on the compiled route.`;
  }
  return null;
}

interface ProposalRow {
  target: string;
  user_id: string | null;
  created_at: string | Date;
  details: Record<string, unknown> | null;
}

async function readLatestProposals(
  flagKeys: readonly string[],
  db: DatabaseAdapter = getNeonDb(),
): Promise<Map<string, { label: string; actorId: string | null; at: string }>> {
  const proposals = new Map<string, { label: string; actorId: string | null; at: string }>();
  if (flagKeys.length === 0) return proposals;
  const rows = await db.query<ProposalRow>(
    `select distinct on (details->>'target')
            details->>'target' as target, user_id, created_at, details
       from public.security_audit_logs
      where event_type = 'admin_action'
        and details->>'action' = $1
        and details->>'target' = any($2::text[])
      order by details->>'target', created_at desc`,
    [ROUTE_PROPOSAL_ACTION, [...flagKeys]],
  );
  for (const row of rows) {
    const after = row.details?.['after'];
    const label = Array.isArray(after) && typeof after[0] === 'string' ? after[0] : null;
    if (!label) continue;
    proposals.set(row.target, {
      label,
      actorId: row.user_id,
      at: new Date(row.created_at).toISOString(),
    });
  }
  return proposals;
}

// A change that edits the cohort's account list records the list, before and after,
// in the audit entries that follow the label (`entry[0]`), so a rollback can restore
// it. The audit detail keeps at most AUDIT_DETAIL_ARRAY_LIMIT entries of
// MAX_DETAIL_STRING characters, so the list is packed into entries of that width and
// a list that does not fit is refused before anything is written, never recorded cut.
const COHORT_ENTRY_PREFIX = 'cohort_accounts=';
const AUDIT_ENTRY_WIDTH = 256;

function cohortAuditEntries(accountIds: readonly string[]): string[] {
  const entries: string[] = [];
  let current = '';
  for (const id of accountIds) {
    const next = current === '' ? id : `${current},${id}`;
    if (COHORT_ENTRY_PREFIX.length + next.length > AUDIT_ENTRY_WIDTH && current !== '') {
      entries.push(`${COHORT_ENTRY_PREFIX}${current}`);
      current = id;
    } else {
      current = next;
    }
  }
  entries.push(`${COHORT_ENTRY_PREFIX}${current}`);
  // What the audit store would keep of these entries (it cuts, caps and redacts) must be
  // all of them, with the label's own entry in front.
  const kept = sanitizeAuditDetail({ changesBefore: ['label', ...entries] })['changesBefore'];
  if (
    entries.length > AUDIT_DETAIL_ARRAY_LIMIT - 1 ||
    JSON.stringify(kept) !== JSON.stringify(['label', ...entries])
  ) {
    throw createError.validation(
      'The cohort is too large to record for a rollback. Use fewer accounts, so the change can be undone.',
    );
  }
  return entries;
}

/** The account list a change recorded, or null when the change did not touch the cohort. */
function cohortFromAuditEntries(entries: readonly string[]): string[] | null {
  const parts = entries
    .slice(1)
    .filter((entry) => entry.startsWith(COHORT_ENTRY_PREFIX))
    .map((entry) => entry.slice(COHORT_ENTRY_PREFIX.length));
  if (parts.length === 0) return null;
  return parts.join(',').split(',').filter(Boolean);
}

function sameAccounts(left: readonly string[], right: readonly string[]): boolean {
  return JSON.stringify([...left]) === JSON.stringify([...right]);
}

function rollbackTarget(
  lastChange: LastAuditedChange | null,
  currentLabel: string,
  currentCohort: readonly string[],
): {
  provider: string | null;
  stage: RouteOverrideStage;
  label: string;
  cohortAccountIds?: string[];
} | null {
  const before = lastChange?.before[0];
  const after = lastChange?.after[0];
  if (!lastChange || !before || after !== currentLabel) return null;
  const cohortBefore = cohortFromAuditEntries(lastChange.before);
  const cohortAfter = cohortFromAuditEntries(lastChange.after);
  // The override must still hold what the change wrote, its account list included.
  if (cohortAfter && !sameAccounts(cohortAfter, currentCohort)) return null;
  // A change that moved neither the stage nor the list has nothing to undo.
  if (before === currentLabel && !cohortBefore) return null;
  const parsed = parseRouteOverrideLabel(before);
  return parsed
    ? { ...parsed, label: before, ...(cohortBefore ? { cohortAccountIds: cohortBefore } : {}) }
    : null;
}

export async function listRouteOverrides(
  nowMs: number = Date.now(),
  viewer?: AuditViewer,
): Promise<RouteOverrideView[]> {
  const definitions = await listFlagDefinitions();
  const byKey = new Map(
    definitions
      .filter((definition) => definition.key.startsWith(ROUTE_OVERRIDE_FLAG_PREFIX))
      .map((definition) => [definition.key, definition]),
  );
  const models = switchableModelKeys()
    .map((modelKey) => ({
      modelKey,
      flagKey: routeOverrideFlagKey(modelKey),
      routes: admittedRoutes(modelKey),
    }))
    .filter((model) => model.routes.length >= 2 || byKey.has(model.flagKey));
  const flagKeys = models.map((model) => model.flagKey);
  const routeIds = models.flatMap((model) => model.routes.map((route) => route.routeId));
  const [health, lastChanges, proposals] = await Promise.all([
    readHealth(routeIds, nowMs),
    readLastAuditedChanges(FLAG_CHANGED_EVENT, flagKeys, undefined, viewer),
    readLatestProposals(flagKeys),
  ]);
  const labels = await resolveActorLabels(
    [...proposals.values()].map((entry) => entry.actorId),
    undefined,
    viewer,
  );

  return models.map(({ modelKey, flagKey, routes }) => {
    const state = readRouteOverrideState(byKey.get(flagKey) ?? null);
    const label = routeOverrideLabel(state.provider, state.stage);
    const compiled = compiledRouteId(modelKey);
    const lastChange = lastChanges.get(flagKey) ?? null;
    const rollback = rollbackTarget(lastChange, label, state.cohortAccountIds);
    const proposal = proposals.get(flagKey);
    return {
      modelKey,
      flagKey,
      compiledRouteId: compiled,
      provider: state.provider,
      stage: state.stage,
      label,
      cohortAccountCount: state.cohortAccountIds.length,
      routes: routes.map((route) => ({
        routeId: route.routeId,
        provider: route.provider,
        compiled: route.routeId === compiled,
        health: health?.[route.routeId] ?? null,
      })),
      healthReadable: health !== null,
      lastChange,
      rollbackTo: rollback?.label ?? null,
      rollbackProvider: rollback ? (rollback.provider ?? state.provider) : null,
      proposal: proposal
        ? {
            label: proposal.label,
            actorLabel: proposal.actorId ? (labels.get(proposal.actorId) ?? null) : null,
            at: proposal.at,
            pending: proposal.label !== label && (!lastChange || proposal.at > lastChange.at),
          }
        : null,
    };
  });
}

/**
 * What a route change did. `cohort` carries the named accounts before and after when the change
 * edited the list, so the staff audit row (read in review, and by a rollback) holds the list too,
 * not only the flag row.
 */
export interface RouteOverrideResult {
  before: string;
  after: string;
  changed: boolean;
  cohort?: { before: string[]; after: string[] };
}

export interface RouteOverrideChange {
  modelKey: string;
  provider: string;
  stage: RouteOverrideStage;
  confirm: string;
  cohortAccountIds?: readonly string[];
}

function requireAdmittedRoute(modelKey: string, provider: string) {
  const route = admittedRoutes(modelKey).find((candidate) => candidate.provider === provider);
  if (!route) {
    throw createError.badRequest(
      `${provider} serves no managed route of ${modelKey} that the catalogue admits.`,
    );
  }
  return route;
}

/** What a proposal or a change may ask for: an admitted route of a switchable model. */
export function validateRouteOverrideTarget(modelKey: string, provider: string): void {
  if (switchableRoutes(modelKey).length === 0) {
    throw createError.badRequest(`${modelKey} has no second managed route to switch to.`);
  }
  requireAdmittedRoute(modelKey, provider);
}

async function writeDefinition(
  existing: FlagDefinition | null,
  next: ReturnType<typeof routeOverrideDefinition>,
): Promise<FlagDefinition> {
  if (!existing) {
    const created = await insertFlagDefinition(next);
    if (!created)
      throw createError.conflict(
        'The route changed while it was being written. Reload and try again.',
      );
    return created;
  }
  const live = existing.archivedAt === null ? existing : await restoreFlagDefinition(existing.key);
  if (!live)
    throw createError.conflict(
      'The route changed while it was being written. Reload and try again.',
    );
  const updated = await updateFlagDefinition(next, live.version);
  if (!updated)
    throw createError.conflict(
      'The route changed while it was being written. Reload and try again.',
    );
  return updated;
}

/**
 * Set the stage one model's route override serves. The typed phrase is checked here,
 * not only in the page, and a stage past the cohort must pass the health gate against
 * the compiled route. `off` is the kill switch: it serves the compiled ranking at once.
 */
export async function setRouteOverride(
  actor: RouteOverrideActor,
  change: RouteOverrideChange,
  status: 'set' | 'rolled_back' = 'set',
  nowMs: number = Date.now(),
): Promise<RouteOverrideResult> {
  const { modelKey, provider, stage } = change;
  validateRouteOverrideTarget(modelKey, provider);
  const target = requireAdmittedRoute(modelKey, provider);
  const phrase = routeChangePhrase(modelKey, provider);
  if (change.confirm.trim() !== phrase) {
    throw createError.validation(`Type "${phrase}" to confirm.`);
  }

  const flagKey = routeOverrideFlagKey(modelKey);
  const existing = await getFlagDefinition(flagKey);
  const current = readRouteOverrideState(existing);
  const before = routeOverrideLabel(current.provider, current.stage);
  const after = routeOverrideLabel(provider, stage);
  const cohortAccountIds = change.cohortAccountIds ?? current.cohortAccountIds;
  const accountsChanged =
    JSON.stringify([...cohortAccountIds]) !== JSON.stringify([...current.cohortAccountIds]);
  if (
    stage === ROUTE_OVERRIDE_STAGE_OFF &&
    current.provider !== null &&
    current.provider !== provider
  ) {
    throw createError.badRequest(
      `The override serves ${current.provider}; name that provider to stop it.`,
    );
  }
  if (before === after && !accountsChanged && !existing?.killSwitch) {
    return { before, after, changed: false };
  }
  // Refused here, before any write, when the list cannot be recorded for a rollback.
  const cohortRecord = accountsChanged
    ? {
        before: cohortAuditEntries(current.cohortAccountIds),
        after: cohortAuditEntries(cohortAccountIds),
      }
    : null;

  const currentWidth = current.provider === provider ? stageWidth(current.stage) : 0;
  if (stageNeedsHealthGate(stage) && stageWidth(stage) > currentWidth) {
    const compiled = compiledRouteId(modelKey);
    if (compiled !== target.routeId) {
      const routeIds = compiled ? [target.routeId, compiled] : [target.routeId];
      const health = await readHealth(routeIds, nowMs);
      if (!health) {
        throw createError.serviceUnavailable(
          'Route health could not be read, so the stage cannot widen. Nothing changed.',
        );
      }
      const refusal = routeHealthGateRefusal(
        health[target.routeId] ?? toReading(undefined),
        compiled ? (health[compiled] ?? null) : null,
        await readRouteHealthGate(),
      );
      if (refusal) throw createError.conflict(`${refusal} Nothing changed.`);
    }
  }

  const written = await writeDefinition(
    existing,
    routeOverrideDefinition(modelKey, provider, stage, cohortAccountIds),
  );
  await recordAuditEvent({
    userId: actor.userId,
    eventType: FLAG_CHANGED_EVENT,
    severity: 'critical',
    request: actor.request,
    surface: 'operator',
    required: true,
    detail: {
      resourceType: ROUTE_OVERRIDE_RESOURCE,
      resourceId: flagKey,
      actorRole: actor.actorRole,
      status,
      changedKeys: [
        'variants',
        'defaultVariant',
        'rules',
        ...(existing?.killSwitch ? ['killSwitch'] : []),
        ...(cohortRecord ? ['cohort_accounts'] : []),
      ],
      changesBefore: [before, ...(cohortRecord?.before ?? [])],
      changesAfter: [after, ...(cohortRecord?.after ?? [])],
      enabled: stage !== ROUTE_OVERRIDE_STAGE_OFF,
      version: String(written.version),
      provider,
    },
  });
  return { before, after, changed: true, ...(cohortRecord ? { cohort: cohortRecord } : {}) };
}

/** Restore the stage the last audited change replaced, if the override still holds what it wrote. */
export async function rollBackRouteOverride(
  actor: RouteOverrideActor,
  modelKey: string,
  confirm: string,
): Promise<RouteOverrideResult> {
  const flagKey = routeOverrideFlagKey(modelKey);
  const [existing, lastChanges] = await Promise.all([
    getFlagDefinition(flagKey),
    readLastAuditedChanges(FLAG_CHANGED_EVENT, [flagKey]),
  ]);
  const current = readRouteOverrideState(existing);
  const currentLabel = routeOverrideLabel(current.provider, current.stage);
  const lastChange = lastChanges.get(flagKey) ?? null;
  const restore = rollbackTarget(lastChange, currentLabel, current.cohortAccountIds);
  if (!restore) {
    throw createError.validation(
      lastChange
        ? 'The override no longer holds what its last recorded change wrote, so there is no single step to undo. Set the stage directly.'
        : 'This override has no recorded earlier stage to roll back to.',
    );
  }
  const provider = restore.provider ?? current.provider;
  if (!provider) throw createError.validation('There is no provider to roll back to.');
  return setRouteOverride(
    actor,
    {
      modelKey,
      provider,
      stage: restore.stage,
      confirm,
      ...(restore.cohortAccountIds ? { cohortAccountIds: restore.cohortAccountIds } : {}),
    },
    'rolled_back',
  );
}

export interface RouteDecisionPreview {
  modelKey: string;
  compiledRouteId: string | null;
  servedRouteId: string | null;
  flagVariant: string | null;
  trace: RoutingDecisionTrace;
}

/**
 * The decision one request from the caller would get for `modelKey`, through the
 * production path (flag evaluation for the caller, decode, the managed request
 * builder, the resolver) and no provider call. The proof that an override took hold.
 */
export async function previewRouteDecision(
  request: Request,
  userId: string,
  modelKey: string,
  nowMs: number = Date.now(),
): Promise<RouteDecisionPreview> {
  if (switchableRoutes(modelKey).length === 0) {
    throw createError.badRequest(`${modelKey} has no second managed route to switch to.`);
  }
  const subject = buildFlagSubject(request, {
    userId,
    workspaceId: null,
    role: null,
    plan: BASELINE_TIER,
    surface: null,
  });
  const evaluations = await evaluateFlagsForSubject(
    subject,
    { keyPrefix: ROUTE_OVERRIDE_FLAG_PREFIX },
    nowMs,
  );
  const { flagVariants } = routingFlagInputs(evaluations);
  const routingRequest = buildManagedCloudRoutingRequest({
    selection: modelKey,
    subscriptionTier: BASELINE_TIER,
    taskType: BASELINE_TASK,
    rollout: {
      region: managedCloudDataRegion(),
      requestId: `route-preview-${nowMs}`,
      capabilitiesInUse: [],
      shadowRequestsToday: {},
      flagVariants,
      promptVariants: {},
    },
  });
  const decision = resolveAutoRoute(routingRequest);
  return {
    modelKey,
    compiledRouteId: compiledRouteId(modelKey),
    servedRouteId: decision.status === 'selected' ? decision.routeId : null,
    flagVariant: flagVariants[routeOverrideFlagKey(modelKey)] ?? null,
    trace: buildRoutingDecisionTrace(routingRequest, decision),
  };
}
