import { beforeEach, describe, expect, it, vi } from 'vitest';
type AuditLastChangeModule = typeof import('@/lib/server/audit-last-change');

vi.mock('server-only', () => ({}));

const store = vi.hoisted(() => ({
  rows: new Map<string, unknown>(),
  audits: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/lib/server/neon-db', () => {
  const handle = {
    query: vi.fn(async (sql: string, params?: unknown[]) => {
      if (sql.startsWith('select key, value from public.platform_settings')) {
        return [...store.rows].map(([key, value]) => ({ key, value }));
      }
      if (sql.includes('select value from public.platform_settings where key')) {
        return store.rows.has(String(params?.[0]))
          ? [{ value: store.rows.get(String(params?.[0])) }]
          : [];
      }
      if (sql.includes('from public.security_audit_logs')) {
        const keys = (params?.[2] as string[] | undefined) ?? [];
        const newest = new Map<string, Record<string, unknown>>();
        for (const audit of store.audits) {
          const id = String(audit['resource_id']);
          if (keys.includes(id))
            newest.set(id, {
              resource_id: id,
              user_id: 'ceo',
              created_at: new Date(),
              details: audit,
            });
        }
        return [...newest.values()];
      }
      return [];
    }),
    execute: vi.fn(async (sql: string, params?: unknown[]) => {
      if (sql.startsWith('insert into public.platform_settings')) {
        store.rows.set(String(params?.[0]), JSON.parse(String(params?.[1])));
      }
      if (sql.startsWith('delete from public.platform_settings'))
        store.rows.delete(String(params?.[0]));
      return 1;
    }),
    transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) => work(handle)),
  };
  return { getNeonDb: () => handle };
});
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  recordAuditEvent: vi.fn(async (event: { detail: Record<string, unknown> }) => {
    store.audits.push({
      ...event.detail,
      resource_type: event.detail['resourceType'],
      resource_id: event.detail['resourceId'],
    });
  }),
}));
vi.mock('@/lib/server/audit-last-change', async (importOriginal) => ({
  ...(await importOriginal<AuditLastChangeModule>()),
  resolveActorLabels: vi.fn(async () => new Map()),
  readLastAuditedChanges: vi.fn(async () => new Map()),
  readLastAuditedChangesByChangedKey: vi.fn(async () => new Map()),
  readNewestAuditRecord: vi.fn(async () => null),
}));

import { clearSettingsCache, rollBackSetting, setSetting } from '@/lib/server/settings-registry';
import {
  readRouteHealthGate,
  routeHealthGateRefusal,
  type RouteHealthReading,
} from '../route-override-admin';

const config = { reliabilityFloor: 0.9, minSamples: 20 };
const incumbent: RouteHealthReading = {
  available: true,
  sampleCount: 100,
  successRate: 0.99,
  serverErrorRate: 0.005,
  timeoutRate: 0.005,
  ttftP95Ms: 1000,
};
const slowTarget: RouteHealthReading = { ...incumbent, ttftP95Ms: 1400 };
const actor = {
  userId: 'user_ceo',
  staff: { kind: 'platform_admin' } as const,
  request: new Request('http://localhost:3000/api/admin/settings'),
};

async function refusalNow(): Promise<string | null> {
  return routeHealthGateRefusal(slowTarget, incumbent, await readRouteHealthGate(), config);
}

beforeEach(() => {
  store.rows.clear();
  store.audits.length = 0;
  clearSettingsCache();
});

describe('the route health gate reads its thresholds from the settings registry', () => {
  it('refuses a route 40 percent slower under the default gate of 25 percent', async () => {
    expect(await readRouteHealthGate()).toEqual({
      maxSuccessRateDrop: 0.02,
      maxErrorRateRise: 0.02,
      maxTtftP95Ratio: 1.25,
    });
    expect(await refusalNow()).toContain('slowest first tokens');
  });

  it('lets the same route widen once the CEO raises the ratio, and refuses again after the rollback', async () => {
    await setSetting(actor, 'route_health_max_ttft_p95_ratio', 1.5);
    // Another instance, which holds no cache of its own, reads the stored value.
    clearSettingsCache();
    expect(await refusalNow()).toBeNull();

    await rollBackSetting(actor, 'route_health_max_ttft_p95_ratio', null);
    clearSettingsCache();
    expect(await refusalNow()).toContain('slowest first tokens');
    expect(store.audits.map((audit) => audit['status'])).toEqual(['set', 'rolled_back']);
  });

  it('tightens the gate when the success rate drop is lowered', async () => {
    const slightlyWorse: RouteHealthReading = { ...incumbent, successRate: 0.975 };
    const gate = await readRouteHealthGate();
    expect(routeHealthGateRefusal(slightlyWorse, incumbent, gate, config)).toBeNull();
    await setSetting(actor, 'route_health_max_success_rate_drop', 0.01);
    clearSettingsCache();
    expect(
      routeHealthGateRefusal(slightlyWorse, incumbent, await readRouteHealthGate(), config),
    ).toContain('succeeds on');
  });
});
