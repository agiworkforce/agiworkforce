/**
 * W16: a deploy rollback to an older catalog must not reopen a route a newer
 * catalog restricted. The hold starts in the newer catalog only, reaches the
 * store when an instance runs that catalog, and then binds an instance running
 * the older catalog through real admission.
 */
import { describe, expect, it, vi } from 'vitest';
import { modelRegistry } from '@agiworkforce/model-registry';
import {
  explainRouteAdmission,
  resolveAutoRoute,
  routeDimensionsOf,
  type AutoRoutingRequest,
} from '@agiworkforce/routing';
type OriginalModule3 = typeof import('@/lib/logger');
type OriginalModule2 = typeof import('@/lib/security-audit');
type OriginalModule1 = typeof import('@/lib/server/neon-db');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule3>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule2>()),
  recordAuditEvent: vi.fn(),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule1>()),
  getNeonDb: () => {
    throw new Error('no database in this test');
  },
}));

import {
  catalogMandatorySubjects,
  createMandatoryRestrictionReader,
  type MandatoryRestrictionStore,
  type MandatorySubject,
} from '../mandatory-restrictions';
import {
  switchedOffForRouting,
  withMandatory,
  type InferenceSwitchedOff,
} from '../inference-kill-switches';

type Routes = Record<
  string,
  {
    modelKey: string;
    trustModes: string[];
    availability: string;
    qualification?: { status: string; reasons: string[] };
  }
>;
const runningCatalog = modelRegistry.routes as unknown as Routes;

/** The managed head of an explicit pick that has no other route of its model to rotate onto. */
const ROUTE_ID = Object.keys(runningCatalog)
  .sort()
  .find((id) => {
    const route = runningCatalog[id]!;
    if (!route.trustModes.includes('managed_cloud') || routeDimensionsOf(id)?.gateway === null) {
      return false;
    }
    const head = resolveAutoRoute({
      selection: route.modelKey,
      taskType: 'general',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
    });
    return (
      head.status === 'selected' &&
      head.routeId === id &&
      head.fallbacks.every((fallback) => fallback.modelKey !== route.modelKey) &&
      routeDimensionsOf(id)?.downstream?.mode === 'pinned'
    );
  })!;
const MODEL_KEY = runningCatalog[ROUTE_ID]!.modelKey;
const ROUTE_OPERATOR = routeDimensionsOf(ROUTE_ID)!.downstream!.operators[0]!;
const ROUTE_DEVELOPER = routeDimensionsOf(ROUTE_ID)!.developer!;
const NOTHING: InferenceSwitchedOff = { modelKeys: [], providers: [], routeIds: [] };

/** The catalog a later deploy shipped: the same routes, with this one held. */
function newerCatalog(): Routes {
  return {
    ...runningCatalog,
    [ROUTE_ID]: {
      ...runningCatalog[ROUTE_ID]!,
      qualification: { status: 'disabled', reasons: ['training'] },
    },
  };
}

/** The table's rules in memory: one active row per subject, revisions only grow, lifts not deletes. */
function memoryStore() {
  let revision = 0;
  const rows: { subject: MandatorySubject; imposed: number; lifted: number | null }[] = [];
  const active = (kind: string, id: string) =>
    rows.find((row) => row.subject.kind === kind && row.subject.id === id && row.lifted === null);
  const store: MandatoryRestrictionStore = {
    async promote(subjects) {
      for (const subject of subjects) {
        if (!active(subject.kind, subject.id))
          rows.push({ subject, imposed: ++revision, lifted: null });
      }
    },
    async readActive() {
      return {
        revision,
        subjects: rows.filter((row) => row.lifted === null).map((row) => row.subject),
      };
    },
    async impose(input) {
      if (active(input.kind, input.id)) return { imposed: false, revision: null };
      rows.push({ subject: input, imposed: ++revision, lifted: null });
      return { imposed: true, revision };
    },
    async lift(input) {
      const row = active(input.kind, input.id);
      if (!row) return { lifted: false, revision: null };
      row.lifted = ++revision;
      return { lifted: true, revision };
    },
  };
  return store;
}

function managedPick(switchedOff = NOTHING): AutoRoutingRequest {
  return {
    selection: MODEL_KEY,
    taskType: 'general',
    subscriptionTier: 'max',
    trustMode: 'managed_cloud',
    switchedOff: switchedOffForRouting(switchedOff),
  };
}

describe('mandatory restrictions across a deploy rollback', () => {
  it('starts from a route the running (older) catalog admits', () => {
    expect(explainRouteAdmission(ROUTE_ID, managedPick())).toEqual([]);
    expect(catalogMandatorySubjects(runningCatalog).map((s) => s.id)).not.toContain(ROUTE_ID);
    expect(catalogMandatorySubjects(newerCatalog()).map((s) => s.id)).toContain(ROUTE_ID);
  });

  it('keeps the newer catalog hold after rolling back to the older catalog', async () => {
    const store = memoryStore();
    // The newer deploy's instance runs once and promotes its holds.
    await createMandatoryRestrictionReader(
      () => store,
      catalogMandatorySubjects(newerCatalog()),
    ).read();

    // Rolled back: an instance on the older catalog, which does not hold the route.
    const rolledBack = createMandatoryRestrictionReader(
      () => store,
      catalogMandatorySubjects(runningCatalog),
    );
    const read = await rolledBack.read();
    expect(read.status).toBe('read');
    if (read.status !== 'read') return;
    const switchedOff = withMandatory(NOTHING, read.set);

    expect(explainRouteAdmission(ROUTE_ID, managedPick(switchedOff))).toEqual([
      `route ${ROUTE_ID} is switched off`,
    ]);
    const decision = resolveAutoRoute(managedPick(switchedOff));
    if (decision.status === 'selected') expect(decision.routeId).not.toBe(ROUTE_ID);
  });

  it('reopens only after an audited lift, never by a catalog change alone', async () => {
    const store = memoryStore();
    await createMandatoryRestrictionReader(
      () => store,
      catalogMandatorySubjects(newerCatalog()),
    ).read();
    const reader = createMandatoryRestrictionReader(
      () => store,
      catalogMandatorySubjects(runningCatalog),
    );
    expect((await reader.read()).status).toBe('read');

    await store.lift({
      kind: 'route',
      id: ROUTE_ID,
      actorUserId: 'admin-1',
      reason: 'requalified',
    });
    const read = await reader.read();
    if (read.status !== 'read') throw new Error('store should read');
    expect(read.set.subjects.map((s) => s.id)).not.toContain(ROUTE_ID);
    expect(explainRouteAdmission(ROUTE_ID, managedPick(withMandatory(NOTHING, read.set)))).toEqual(
      [],
    );
  });

  it('refuses an older revision of the store and keeps the newer set', async () => {
    const answers = [
      { revision: 7, subjects: [{ kind: 'route' as const, id: ROUTE_ID, reason: 'held' }] },
      { revision: 3, subjects: [] },
    ];
    const reader = createMandatoryRestrictionReader(
      () => ({ ...memoryStore(), readActive: async () => answers.shift()! }),
      [],
    );
    await reader.read();
    const stale = await reader.read();
    expect(stale).toMatchObject({ status: 'read', set: { revision: 7 } });
  });

  it('keeps the last set when the store becomes unreadable, and refuses on a cold instance', async () => {
    let up = true;
    const store = memoryStore();
    await store.impose({
      kind: 'operator',
      id: 'baseten',
      actorUserId: 'admin-1',
      reason: 'incident',
    });
    const reader = createMandatoryRestrictionReader(() => {
      if (!up) throw new Error('down');
      return store;
    }, []);
    await reader.read();
    up = false;
    const warm = await reader.read();
    expect(warm.status === 'read' && warm.set.subjects.map((s) => s.id)).toEqual(['baseten']);

    const cold = createMandatoryRestrictionReader(() => {
      throw new Error('down');
    }, []);
    expect(await cold.read()).toEqual({ status: 'unverifiable' });
  });

  it('refuses every route reaching a restricted operator, gateway or developer', () => {
    const switchedOff = withMandatory(NOTHING, {
      revision: 1,
      subjects: [{ kind: 'operator', id: ROUTE_OPERATOR, reason: 'incident' }],
    });
    expect(explainRouteAdmission(ROUTE_ID, managedPick(switchedOff))).toEqual([
      `route ${ROUTE_ID} reaches ${ROUTE_OPERATOR}, which is switched off`,
    ]);
    const developer = withMandatory(NOTHING, {
      revision: 1,
      subjects: [{ kind: 'developer', id: ROUTE_DEVELOPER, reason: 'legal' }],
    });
    expect(resolveAutoRoute(managedPick(developer)).status).toBe('unavailable');
  });
});
