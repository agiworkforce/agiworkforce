import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('@/lib/security-audit');
import { modelRegistry } from '@agiworkforce/model-registry';
type FlagStoreModule = typeof import('../flag-store');

vi.mock('server-only', () => ({}));

const store = vi.hoisted(() => ({
  insertFlagDefinition: vi.fn(),
  updateFlagDefinition: vi.fn(),
  getFlagDefinition: vi.fn(),
  setFlagKillSwitch: vi.fn(),
  archiveFlagDefinition: vi.fn(),
  upsertFlagOverride: vi.fn(),
}));
vi.mock('../flag-store', async (importOriginal) => ({
  ...(await importOriginal<FlagStoreModule>()),
  ...store,
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  recordAuditEvent: vi.fn(),
}));

import {
  archiveFlag,
  createFlag,
  setFlagOverride,
  toggleFlagKillSwitch,
  updateFlag,
} from '../flag-admin-service';
import { FlagDefinitionInputSchema, type FlagDefinition } from '../flag-definition';
import { evaluateFlag, type FlagSubject } from '../evaluate-flags';
import {
  parseRouteOverrideLabel,
  parseRouteOverrideStage,
  routeOverrideFlagKey,
  routeOverrideLabel,
  stageNeedsHealthGate,
  stageWidth,
} from '../route-override-key';
import { archivableStaleFlags } from '../stale-flags';
import {
  decodeOperatorRouteOrder,
  modelKeyForRouteOverrideFlag,
  readRouteOverrideState,
  routeOverrideDefinition,
  switchableModelKeys,
  switchableRoutes,
} from '@/lib/server/managed-cloud-routing/route-overrides';

const modelKeys = Object.keys(modelRegistry.models);
const switchable = switchableModelKeys()[0];
if (!switchable) throw new Error('the catalogue has no model with two managed routes');
const routes = switchableRoutes(switchable);
const provider = routes[1]!.provider;
const actor = { userId: 'user_ceo', request: new Request('http://localhost/api/admin') };

function stored(input: ReturnType<typeof routeOverrideDefinition>): FlagDefinition {
  return { ...input, version: 1, archivedAt: null, createdAt: 'now', updatedAt: 'now' };
}

beforeEach(() => {
  for (const mock of Object.values(store)) mock.mockReset();
});

describe('route override keys', () => {
  it('gives every compiled model its own valid key', () => {
    const keys = modelKeys.map(routeOverrideFlagKey);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) {
      expect(FlagDefinitionInputSchema.shape.key.safeParse(key).success, key).toBe(true);
    }
    for (const modelKey of modelKeys) {
      expect(modelKeyForRouteOverrideFlag(routeOverrideFlagKey(modelKey))).toBe(modelKey);
    }
    expect(modelKeyForRouteOverrideFlag('routing.route.not-a-model')).toBeNull();
  });

  it('parses only the four stage shapes, and orders them by reach', () => {
    for (const valid of ['off', 'cohort', 'percent:1', 'percent:99', 'all']) {
      expect(parseRouteOverrideStage(valid)).toBe(valid);
    }
    for (const invalid of ['percent:0', 'percent:100', 'percent:5.5', 'everyone', '']) {
      expect(parseRouteOverrideStage(invalid)).toBeNull();
    }
    expect(stageWidth('off')).toBeLessThan(stageWidth('cohort'));
    expect(stageWidth('cohort')).toBeLessThan(stageWidth('percent:1'));
    expect(stageWidth('percent:99')).toBeLessThan(stageWidth('all'));
    expect(stageNeedsHealthGate('cohort')).toBe(false);
    expect(stageNeedsHealthGate('percent:1')).toBe(true);
  });

  it('round-trips the audit label a rollback restores', () => {
    expect(routeOverrideLabel(null, 'all')).toBe('off');
    expect(routeOverrideLabel(provider, 'off')).toBe('off');
    for (const stage of ['cohort', 'percent:10', 'all'] as const) {
      expect(parseRouteOverrideLabel(routeOverrideLabel(provider, stage))).toEqual({
        provider,
        stage,
      });
    }
    expect(parseRouteOverrideLabel('off')).toEqual({ provider: null, stage: 'off' });
    expect(parseRouteOverrideLabel(`${provider}:off`)).toBeNull();
  });
});

describe('route override definitions', () => {
  it('stores each stage so that reading it back gives the same stage', () => {
    for (const stage of ['off', 'cohort', 'percent:25', 'all'] as const) {
      const definition = stored(routeOverrideDefinition(switchable, provider, stage, ['user_a']));
      expect(readRouteOverrideState(definition)).toEqual({
        provider,
        stage,
        cohortAccountIds: ['user_a'],
      });
    }
  });

  it('serves the route to staff and named accounts at the cohort stage, and to nobody else', () => {
    const definition = stored(routeOverrideDefinition(switchable, provider, 'cohort', ['user_a']));
    const subject: FlagSubject = {
      userId: 'user_b',
      workspaceId: null,
      role: null,
      plan: null,
      region: null,
      country: null,
      surface: null,
      clientVersion: null,
    };
    expect(evaluateFlag(definition, { ...subject, internalStaff: true }, {}, 0).variant).toBe(
      provider,
    );
    expect(evaluateFlag(definition, { ...subject, userId: 'user_a' }, {}, 0).variant).toBe(
      provider,
    );
    expect(evaluateFlag(definition, subject, {}, 0).variant).toBe('off');
  });

  it('serves off to everyone once killed', () => {
    const definition = {
      ...stored(routeOverrideDefinition(switchable, provider, 'all', [])),
      killSwitch: true,
    };
    expect(readRouteOverrideState(definition).stage).toBe('off');
    const subject: FlagSubject = {
      userId: 'user_b',
      workspaceId: null,
      role: null,
      plan: null,
      region: null,
      country: null,
      surface: null,
      clientVersion: null,
    };
    expect(evaluateFlag(definition, subject, {}, 0).variant).toBe('off');
  });

  it('decodes only a compiled managed route of the flag model', () => {
    const key = routeOverrideFlagKey(switchable);
    expect(decodeOperatorRouteOrder({ [key]: provider })).toEqual({
      [switchable]: routes[1]!.routeId,
    });
    expect(decodeOperatorRouteOrder({ [key]: 'off' })).toEqual({});
    expect(decodeOperatorRouteOrder({ [key]: 'not-a-provider' })).toEqual({});
    expect(decodeOperatorRouteOrder({ 'routing.route.not-a-model': provider })).toEqual({});
    expect(decodeOperatorRouteOrder({ 'routing.observed_health': 'on' })).toEqual({});
  });
});

describe('the routing control is the only writer', () => {
  const key = routeOverrideFlagKey(switchable);
  const input = routeOverrideDefinition(switchable, provider, 'all', []);

  it('refuses every generic flag write, before touching the store', async () => {
    await expect(createFlag(actor, input)).rejects.toThrow(/routing control/);
    await expect(updateFlag(actor, input, 1)).rejects.toThrow(/routing control/);
    await expect(toggleFlagKillSwitch(actor, key, true)).rejects.toThrow(/routing control/);
    await expect(archiveFlag(actor, key)).rejects.toThrow(/routing control/);
    await expect(
      setFlagOverride(actor, key, {
        subject: 'user',
        subjectId: 'user_a',
        variant: provider,
      } as never),
    ).rejects.toThrow(/routing control/);
    for (const mock of Object.values(store)) expect(mock).not.toHaveBeenCalled();
  });

  it('is never archived by the stale clean-up, even fully rolled out', () => {
    const stale = [
      {
        key,
        reason: 'fully_rolled_out',
        ageDays: 400,
        updatedAt: '',
        expiresAt: null,
        killSwitch: false,
      },
    ] as Parameters<typeof archivableStaleFlags>[0];
    expect(archivableStaleFlags(stale)).toEqual([]);
  });
});
