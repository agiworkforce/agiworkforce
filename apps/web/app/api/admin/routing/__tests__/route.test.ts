import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
type ApiAuthModule = typeof import('@/lib/api-auth');
type StaffAccessModule = typeof import('@/lib/server/staff-access');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  PINO_LEVELS: vi.fn(),
  loggerOptions: vi.fn(),
  resolveLogLevel: vi.fn(),
  shouldUsePrettyLogTransport: vi.fn(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));

interface StoredDefinition {
  key: string;
  killSwitch: boolean;
  variants: string[];
  defaultVariant: string;
  rules: Array<{ id: string; variant?: string; conditions?: { userIds?: string[] } }>;
  archivedAt: string | null;
  version: number;
  [field: string]: unknown;
}

interface Reading {
  available: boolean;
  sampleCount: number;
  successRate: number;
  serverErrorRate: number;
  timeoutRate: number;
  ttftP95Ms?: number;
  consecutiveFailures: number;
  halfOpen: boolean;
  rateLimitRate: number;
  streamCorruptionRate: number;
}

const state = vi.hoisted(() => ({
  definitions: new Map<string, StoredDefinition>(),
  audits: [] as Array<{
    userId: string;
    eventType: string;
    detail: Record<string, unknown>;
    severity?: string;
    required?: boolean;
  }>,
  security: [] as Array<{ userId: string; details: Record<string, unknown> }>,
  health: {} as Record<string, Reading>,
  healthUnreadable: false,
}));

vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  getClerkAuthUser: vi.fn(),
  assertAccountActive: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/staff-access', async (importOriginal) => ({
  ...(await importOriginal<StaffAccessModule>()),
  resolveStaffContext: vi.fn(),
}));

vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  BLOCK_APPEAL_PATH: '/support',
  logRateLimitExceeded: vi.fn(async () => undefined),
  recordAuditEvent: vi.fn(async (event: (typeof state.audits)[number]) => {
    if (!event.eventType.startsWith('step_up_')) state.audits.push(event);
  }),
  logSecurityEvent: vi.fn(async (event: { userId: string; details: Record<string, unknown> }) => {
    state.security.push(event);
  }),
}));

vi.mock('@/lib/server/audit-last-change', async (importOriginal) => ({
  ...(await importOriginal<AuditLastChangeModule>()),
  resolveActorLabels: vi.fn(
    async (ids: ReadonlyArray<string | null>) =>
      new Map(ids.filter((id): id is string => !!id).map((id) => [id, id])),
  ),
  readLastAuditedChanges: vi.fn(async (_type: string, ids: readonly string[]) => {
    const changes = new Map();
    for (const id of ids) {
      const index = state.audits.map((a) => a.detail['resourceId']).lastIndexOf(id);
      const last = state.audits[index];
      if (last) {
        changes.set(id, {
          actorId: last.userId,
          actorLabel: last.userId,
          at: new Date(Date.UTC(2026, 11, 8, 0, index)).toISOString(),
          status: last.detail['status'],
          before: last.detail['changesBefore'],
          after: last.detail['changesAfter'],
        });
      }
    }
    return changes;
  }),
}));

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({
    query: async (sql: string, params: unknown[]) => {
      if (!sql.includes('security_audit_logs')) return [];
      const [action, targets] = params as [string, string[]];
      const latest = new Map<string, unknown>();
      state.security.forEach((event, index) => {
        const target = event.details['target'] as string;
        if (event.details['action'] !== action || !targets.includes(target)) return;
        latest.set(target, {
          target,
          user_id: event.userId,
          created_at: new Date(Date.UTC(2026, 11, 8, 1, index)),
          details: event.details,
        });
      });
      return [...latest.values()];
    },
  }),
}));

vi.mock('@/lib/services/free-lane/runtime-state-service', async (importOriginal) => ({
  ...(await importOriginal<RuntimeStateModule>()),
  getRouteHealthSnapshot: vi.fn(async (routeIds: readonly string[]) => {
    if (state.healthUnreadable) throw new Error('route health store unreachable');
    return Object.fromEntries(
      routeIds.flatMap((routeId) =>
        state.health[routeId] ? [[routeId, state.health[routeId]]] : [],
      ),
    );
  }),
}));

vi.mock('@/lib/feature-flags/flag-store', async (importOriginal) => ({
  ...(await importOriginal<FlagStoreModule>()),
  getFlagDefinition: vi.fn(async (key: string) => state.definitions.get(key) ?? null),
  listFlagDefinitions: vi.fn(async () => [...state.definitions.values()]),
  getActiveFlagDefinitions: vi.fn(async () => [...state.definitions.values()]),
  getSubjectOverrides: vi.fn(async () => []),
  insertFlagDefinition: vi.fn(async (input: StoredDefinition) => {
    if (state.definitions.has(input.key)) return null;
    const created = { ...input, archivedAt: null, version: 1, createdAt: 'now', updatedAt: 'now' };
    state.definitions.set(input.key, created);
    return created;
  }),
  restoreFlagDefinition: vi.fn(async (key: string) => state.definitions.get(key) ?? null),
  updateFlagDefinition: vi.fn(async (input: StoredDefinition, expectedVersion: number) => {
    const existing = state.definitions.get(input.key);
    if (!existing || existing.version !== expectedVersion) return null;
    const updated = { ...existing, ...input, version: existing.version + 1 };
    state.definitions.set(input.key, updated);
    return updated;
  }),
}));

import { routeChangePhrase, routeOverrideFlagKey } from '@/lib/feature-flags/route-override-key';
import type { FlagDefinition } from '@/lib/feature-flags/flag-definition';
import { readRouteOverrideState } from '@/lib/server/managed-cloud-routing/route-overrides';
import type { RouteOverrideView } from '@/lib/server/managed-cloud-routing/route-override-admin';
import {
  actAs,
  capabilityOf,
  expectCapabilityGate,
  stepUpHeaders,
  userIdOf,
  type ActorName,
} from '../../__tests__/staff-actors';
import {
  routeOverrideStepUpScope,
  routeRollbackStepUpScope,
} from '@agiworkforce/cloud-contracts/staff-console';
import { DELETE, GET, POST } from '../route';
import { POST as PROPOSE } from '../proposals/route';

type RateLimitModule = typeof import('@/lib/rate-limit');
type CsrfModule = typeof import('@/lib/csrf');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type AuditLastChangeModule = typeof import('@/lib/server/audit-last-change');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type FlagStoreModule = typeof import('@/lib/feature-flags/flag-store');
type RuntimeStateModule = typeof import('@/lib/services/free-lane/runtime-state-service');

const URL_BASE = 'http://localhost:3000/api/admin/routing';
const MIN_SAMPLES = 20;

function healthy(samples: number, successRate = 1): Reading {
  return {
    available: true,
    halfOpen: false,
    consecutiveFailures: 0,
    sampleCount: samples,
    successRate,
    serverErrorRate: 1 - successRate,
    timeoutRate: 0,
    rateLimitRate: 0,
    streamCorruptionRate: 0,
    ttftP95Ms: 800,
  };
}

function send(
  method: 'POST' | 'DELETE',
  body: Record<string, unknown>,
  options: { actor?: ActorName; proof?: boolean; path?: string; scope?: string } = {},
): NextRequest {
  const { actor = 'ceo', proof = true, path = '' } = options;
  const modelKey = String(body['modelKey'] ?? 'none');
  // The proof the page would mint: a change names model, provider and stage; a rollback, the model.
  const scope =
    options.scope ??
    (method === 'DELETE'
      ? routeRollbackStepUpScope(modelKey)
      : path === ''
        ? routeOverrideStepUpScope(modelKey, String(body['provider']), String(body['stage']))
        : modelKey);
  return new NextRequest(`${URL_BASE}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(proof ? stepUpHeaders(actor, 'admin.routing_change', scope) : {}),
    },
    body: JSON.stringify(body),
  });
}

async function list(query = ''): Promise<{
  overrides: RouteOverrideView[];
  preview?: {
    servedRouteId: string;
    compiledRouteId: string;
    trace: { inputs: { operatorRouteId: string | null }; routeId: string };
  };
}> {
  const res = await GET(new NextRequest(`${URL_BASE}${query}`));
  expect(res.status).toBe(200);
  return res.json();
}

let model: { modelKey: string; target: { routeId: string; provider: string }; compiled: string };

beforeEach(async () => {
  state.definitions.clear();
  state.audits.length = 0;
  state.security.length = 0;
  state.health = {};
  state.healthUnreadable = false;
  vi.unstubAllEnvs();
  vi.stubEnv('AGI_PLATFORM_ADMIN_USER_IDS', userIdOf('ceo'));
  actAs('ceo');
  const { overrides } = await list();
  const candidate = overrides.find(
    (entry) => entry.compiledRouteId && entry.routes.some((route) => !route.compiled),
  );
  if (!candidate?.compiledRouteId) throw new Error('no switchable model in the catalogue');
  const target = candidate.routes.find((route) => !route.compiled)!;
  model = { modelKey: candidate.modelKey, target, compiled: candidate.compiledRouteId };
});

function change(stage: string, extra: Record<string, unknown> = {}) {
  return {
    modelKey: model.modelKey,
    provider: model.target.provider,
    stage,
    confirm: routeChangePhrase(model.modelKey, model.target.provider),
    ...extra,
  };
}

const stored = () => state.definitions.get(routeOverrideFlagKey(model.modelKey));

describe('routing control capability gates', () => {
  it('opens reads to the CEO and Engineering, changes to the CEO only, proposals to both', async () => {
    expect(capabilityOf('POST', 'admin/routing')).toBe('model_routing.apply');
    await expectCapabilityGate(capabilityOf('GET', 'admin/routing'), () =>
      GET(new NextRequest(URL_BASE)),
    );
    await expectCapabilityGate(capabilityOf('POST', 'admin/routing'), () =>
      POST(send('POST', { bad: true }, { proof: false })),
    );
    await expectCapabilityGate(capabilityOf('DELETE', 'admin/routing'), () =>
      DELETE(send('DELETE', { bad: true }, { proof: false })),
    );
    await expectCapabilityGate(capabilityOf('POST', 'admin/routing/proposals'), () =>
      PROPOSE(send('POST', { bad: true }, { proof: false, path: '/proposals' })),
    );
    expect(state.definitions.size).toBe(0);
  });
});

describe('setting a route override', () => {
  it('offers only admitted routes, each marked against the compiled one', async () => {
    const { overrides } = await list();
    for (const entry of overrides) {
      expect(entry.routes.length).toBeGreaterThanOrEqual(2);
      expect(entry.routes.filter((route) => route.compiled).length).toBeLessThanOrEqual(1);
      expect(entry.stage).toBe('off');
    }
  });

  it('puts the cohort on the chosen route, with two audit records naming the role', async () => {
    const res = await POST(send('POST', change('cohort')));
    expect(res.status).toBe(200);

    expect(stored()).toMatchObject({
      variants: ['off', model.target.provider],
      defaultVariant: 'off',
      killSwitch: false,
    });
    expect(state.audits).toHaveLength(1);
    expect(state.audits[0]).toMatchObject({
      userId: userIdOf('ceo'),
      eventType: 'feature_flag_changed',
      severity: 'critical',
      required: true,
      detail: {
        resourceType: 'route_override',
        resourceId: routeOverrideFlagKey(model.modelKey),
        actorRole: 'platform_admin',
        status: 'set',
        changesBefore: ['off'],
        changesAfter: [`${model.target.provider}:cohort`],
      },
    });
    expect(state.security.at(-1)).toMatchObject({
      details: {
        action: 'routing_route_set',
        actorRole: 'platform_admin',
        target: routeOverrideFlagKey(model.modelKey),
        before: ['off'],
        after: [`${model.target.provider}:cohort`],
      },
    });
    const { overrides } = await list();
    expect(overrides.find((entry) => entry.modelKey === model.modelKey)).toMatchObject({
      stage: 'cohort',
      provider: model.target.provider,
      rollbackTo: 'off',
    });
  });

  it('refuses without a fresh proof, and changes nothing', async () => {
    const res = await POST(send('POST', change('cohort'), { proof: false }));
    expect(res.status).toBe(403);
    expect(stored()).toBeUndefined();
    expect(state.audits).toHaveLength(0);
    expect(state.security).toHaveLength(0);
  });

  it.each([
    [
      'another provider',
      () => routeOverrideStepUpScope(model.modelKey, 'another_provider', 'cohort'),
    ],
    ['another stage', () => routeOverrideStepUpScope(model.modelKey, model.target.provider, 'all')],
    [
      'another model',
      () => routeOverrideStepUpScope('another-model', model.target.provider, 'cohort'),
    ],
    ['a rollback of the same model', () => routeRollbackStepUpScope(model.modelKey)],
    ['the bare model key an older page minted', () => model.modelKey],
  ])('refuses a proof minted for %s, and changes nothing', async (_label, scopeOf) => {
    const res = await POST(send('POST', change('cohort'), { scope: scopeOf() }));
    expect(res.status).toBe(403);
    expect(stored()).toBeUndefined();
    expect(state.audits).toHaveLength(0);
  });

  it('refuses a rollback on a proof minted for a change of the same model', async () => {
    const proof = routeOverrideStepUpScope(model.modelKey, model.target.provider, 'cohort');
    const res = await DELETE(
      send(
        'DELETE',
        { modelKey: model.modelKey, confirm: routeChangePhrase(model.modelKey, 'x') },
        { scope: proof },
      ),
    );
    expect(res.status).toBe(403);
  });

  it('refuses a phrase that does not name the model and the provider', async () => {
    const res = await POST(send('POST', change('cohort', { confirm: model.modelKey })));
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(stored()).toBeUndefined();
    expect(state.security).toHaveLength(0);
  });

  it('refuses a provider that serves no admitted route of the model', async () => {
    const res = await POST(
      send('POST', {
        ...change('cohort'),
        provider: 'no-such-provider',
        confirm: routeChangePhrase(model.modelKey, 'no-such-provider'),
      }),
    );
    expect(res.status).toBe(400);
    expect(stored()).toBeUndefined();
  });
});

describe('the health gate', () => {
  it('refuses to widen past the cohort before the route has samples, and says why', async () => {
    await POST(send('POST', change('cohort')));
    const before = stored();

    const res = await POST(send('POST', change('percent:10')));

    expect(res.status).toBe(409);
    expect(JSON.stringify(await res.json())).toContain(`0 of the ${MIN_SAMPLES} recent requests`);
    expect(stored()).toEqual(before);
    expect(state.audits).toHaveLength(1);
  });

  it('refuses a route that fails more often than the compiled route', async () => {
    state.health[model.target.routeId] = healthy(MIN_SAMPLES * 2, 0.8);
    state.health[model.compiled] = healthy(MIN_SAMPLES * 2, 0.99);
    await POST(send('POST', change('cohort')));

    const res = await POST(send('POST', change('all')));

    expect(res.status).toBe(409);
    expect(JSON.stringify(await res.json())).toContain('compiled route');
    expect(stored()?.defaultVariant).toBe('off');
  });

  it('widens a route that is as healthy as the compiled one', async () => {
    state.health[model.target.routeId] = healthy(MIN_SAMPLES * 2);
    state.health[model.compiled] = healthy(MIN_SAMPLES * 2);
    await POST(send('POST', change('cohort')));

    expect((await POST(send('POST', change('percent:25')))).status).toBe(200);
    expect((await POST(send('POST', change('all')))).status).toBe(200);
    expect(stored()?.defaultVariant).toBe(model.target.provider);
  });

  it('refuses to widen when route health cannot be read, and never gates a retreat', async () => {
    state.health[model.target.routeId] = healthy(MIN_SAMPLES * 2);
    state.health[model.compiled] = healthy(MIN_SAMPLES * 2);
    await POST(send('POST', change('cohort')));
    await POST(send('POST', change('all')));
    state.healthUnreadable = true;

    expect((await POST(send('POST', change('cohort')))).status).toBe(200);
    expect((await POST(send('POST', change('percent:50')))).status).toBe(503);
    expect((await POST(send('POST', change('off')))).status).toBe(200);
  });
});

describe('kill switch, rollback and the decision trace', () => {
  it('serves the operator route to the CEO in the cohort and the compiled route after the kill', async () => {
    await POST(send('POST', change('cohort')));
    const on = await list(`?preview=${encodeURIComponent(model.modelKey)}`);
    expect(on.preview?.servedRouteId).toBe(model.target.routeId);
    expect(on.preview?.trace.routeId).toBe(model.target.routeId);
    expect(on.preview?.trace.inputs.operatorRouteId).toBe(model.target.routeId);

    expect((await POST(send('POST', change('off')))).status).toBe(200);
    const off = await list(`?preview=${encodeURIComponent(model.modelKey)}`);
    expect(off.preview?.servedRouteId).toBe(model.compiled);
    expect(off.preview?.trace.inputs.operatorRouteId).toBeNull();
  });

  it('keeps the compiled route for someone outside the cohort', async () => {
    vi.stubEnv('AGI_PLATFORM_ADMIN_USER_IDS', 'someone_else');
    await POST(send('POST', change('cohort')));
    const preview = await list(`?preview=${encodeURIComponent(model.modelKey)}`);
    expect(preview.preview?.servedRouteId).toBe(model.compiled);
  });

  it('rolls the kill back to the stage it replaced', async () => {
    await POST(send('POST', change('cohort')));
    await POST(send('POST', change('off')));

    const res = await DELETE(
      send('DELETE', {
        modelKey: model.modelKey,
        confirm: routeChangePhrase(model.modelKey, model.target.provider),
      }),
    );

    expect(res.status).toBe(200);
    expect(state.audits.at(-1)?.detail).toMatchObject({
      status: 'rolled_back',
      changesBefore: ['off'],
      changesAfter: [`${model.target.provider}:cohort`],
    });
    expect(state.security.at(-1)?.details).toMatchObject({ action: 'routing_route_rolled_back' });
    const { overrides } = await list();
    expect(overrides.find((entry) => entry.modelKey === model.modelKey)?.stage).toBe('cohort');
  });

  describe('a change to the cohort account list alone', () => {
    const cohortOf = () =>
      readRouteOverrideState((stored() ?? null) as unknown as FlagDefinition | null)
        .cohortAccountIds;
    const rollBack = () =>
      DELETE(
        send('DELETE', {
          modelKey: model.modelKey,
          confirm: routeChangePhrase(model.modelKey, model.target.provider),
        }),
      );

    it('records the list before and after, and a rollback restores the earlier list', async () => {
      await POST(send('POST', change('cohort', { cohortAccountIds: ['user_a', 'user_b'] })));
      await POST(send('POST', change('cohort', { cohortAccountIds: ['user_c'] })));
      expect(cohortOf()).toEqual(['user_c']);

      expect(state.audits.at(-1)?.detail).toMatchObject({
        status: 'set',
        changedKeys: expect.arrayContaining(['cohort_accounts']),
        changesBefore: [`${model.target.provider}:cohort`, 'cohort_accounts=user_a,user_b'],
        changesAfter: [`${model.target.provider}:cohort`, 'cohort_accounts=user_c'],
      });
      // The staff row, the one a reviewer reads, carries the lists too, not only the flag row.
      expect(state.security.at(-1)).toMatchObject({
        details: {
          action: 'routing_route_set',
          before: [`${model.target.provider}:cohort`, 'cohort_accounts=user_a,user_b'],
          after: [`${model.target.provider}:cohort`, 'cohort_accounts=user_c'],
        },
      });
      const listed = (await list()).overrides.find((entry) => entry.modelKey === model.modelKey);
      expect(listed?.rollbackTo).toBe(`${model.target.provider}:cohort`);

      expect((await rollBack()).status).toBe(200);
      expect(state.security.at(-1)).toMatchObject({
        details: {
          action: 'routing_route_rolled_back',
          before: [`${model.target.provider}:cohort`, 'cohort_accounts=user_c'],
          after: [`${model.target.provider}:cohort`, 'cohort_accounts=user_a,user_b'],
        },
      });
      expect(cohortOf()).toEqual(['user_a', 'user_b']);
      expect(state.audits.at(-1)?.detail).toMatchObject({
        status: 'rolled_back',
        changesBefore: [`${model.target.provider}:cohort`, 'cohort_accounts=user_c'],
        changesAfter: [`${model.target.provider}:cohort`, 'cohort_accounts=user_a,user_b'],
      });
    });

    it('records an emptied list as empty, so a rollback restores the accounts it removed', async () => {
      await POST(send('POST', change('cohort', { cohortAccountIds: ['user_a'] })));
      await POST(send('POST', change('cohort', { cohortAccountIds: [] })));
      expect(cohortOf()).toEqual([]);
      expect((await rollBack()).status).toBe(200);
      expect(cohortOf()).toEqual(['user_a']);
    });

    it('leaves the list alone when a rollback undoes only a stage change', async () => {
      await POST(send('POST', change('cohort', { cohortAccountIds: ['user_a'] })));
      await POST(send('POST', change('off')));
      expect(state.audits.at(-1)?.detail['changesBefore']).toEqual([
        `${model.target.provider}:cohort`,
      ]);
      expect((await rollBack()).status).toBe(200);
      expect(cohortOf()).toEqual(['user_a']);
    });

    it('refuses a rollback once the list is not the one the change wrote', async () => {
      await POST(send('POST', change('cohort', { cohortAccountIds: ['user_a'] })));
      await POST(send('POST', change('cohort', { cohortAccountIds: ['user_b'] })));
      const definition = stored()!;
      state.definitions.set(definition.key, {
        ...definition,
        rules: definition.rules.map((rule) =>
          rule.conditions?.userIds ? { ...rule, conditions: { userIds: ['user_z'] } } : rule,
        ),
      });
      const res = await rollBack();
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
      expect(cohortOf()).toEqual(['user_z']);
    });

    it('refuses a list too large to record for a rollback, and writes nothing', async () => {
      const accounts = Array.from({ length: 300 }, (_, i) => `user_${String(i).padStart(26, '0')}`);
      const res = await POST(send('POST', change('cohort', { cohortAccountIds: accounts })));
      expect(res.status).toBe(400);
      expect(stored()).toBeUndefined();
      expect(state.audits).toHaveLength(0);
    });
  });

  it('refuses a rollback when the override no longer holds what its last change wrote', async () => {
    await POST(send('POST', change('cohort')));
    const definition = stored()!;
    state.definitions.set(definition.key, { ...definition, killSwitch: true });

    const res = await DELETE(
      send('DELETE', {
        modelKey: model.modelKey,
        confirm: routeChangePhrase(model.modelKey, model.target.provider),
      }),
    );

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(state.audits).toHaveLength(1);
  });
});

describe('proposals', () => {
  it('lets Engineering propose without changing what is served, and shows it as pending', async () => {
    actAs('engineering');
    const res = await PROPOSE(
      send(
        'POST',
        { modelKey: model.modelKey, provider: model.target.provider, stage: 'cohort' },
        { actor: 'engineering', proof: false, path: '/proposals' },
      ),
    );

    expect(res.status).toBe(201);
    expect(stored()).toBeUndefined();
    expect(state.security.at(-1)).toMatchObject({
      userId: userIdOf('engineering'),
      details: {
        action: 'routing_route_proposed',
        actorRole: 'engineering',
        before: ['off'],
        after: [`${model.target.provider}:cohort`],
      },
    });
    const { overrides } = await list();
    expect(overrides.find((entry) => entry.modelKey === model.modelKey)?.proposal).toMatchObject({
      label: `${model.target.provider}:cohort`,
      actorLabel: userIdOf('engineering'),
      pending: true,
    });
  });

  it('tells each reader which controls the server will accept from them', async () => {
    actAs('engineering');
    const engineering = (await (await GET(new NextRequest(URL_BASE))).json()) as {
      viewer: unknown;
    };
    expect(engineering.viewer).toEqual({ canApply: false, canPropose: true });
    actAs('ceo');
    const ceo = (await (await GET(new NextRequest(URL_BASE))).json()) as { viewer: unknown };
    expect(ceo.viewer).toEqual({ canApply: true, canPropose: true });
  });

  it('refuses Engineering a change to the route itself', async () => {
    actAs('engineering');
    const res = await POST(send('POST', change('cohort'), { actor: 'engineering' }));
    expect(res.status).toBe(404);
    expect(stored()).toBeUndefined();
  });
});
