import { beforeEach, describe, expect, it, vi } from 'vitest';
import { modelRegistry } from '@agiworkforce/model-registry';
type OriginalModule1 = typeof import('../mandatory-restrictions');

vi.mock('server-only', () => ({}));
type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
vi.unmock('@/lib/feature-flags/inference-kill-switches');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const db = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => db,
}));

vi.mock('../mandatory-restrictions', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule1>()),
  readMandatoryRestrictions: vi.fn(async () => ({
    status: 'read',
    set: { revision: 0, subjects: [] },
  })),
}));

import { resetFlagDefinitionCache } from '../flag-store';
import type { FlagSubject } from '../evaluate-flags';
import { readInferenceKillSwitches, rereadInferenceKillSwitches } from '../inference-kill-switches';
import { modelKillSwitchKey, providerKillSwitchKey, routeKillSwitchKey } from '../kill-switches';

const [ROUTE_ID, ROUTE] = Object.entries(modelRegistry.routes)[0]!;
const MODEL_KEY = ROUTE.modelKey;
const NOW = Date.parse('2026-11-29T12:00:00.000Z');
const SUBJECT: FlagSubject = {
  userId: 'user-1',
  workspaceId: '11111111-1111-4111-8111-111111111111',
  role: null,
  plan: 'premium',
  region: 'us',
  country: null,
  surface: 'web',
  clientVersion: null,
};

function row(key: string, killSwitch = true) {
  return {
    key,
    description: `switch for ${key}`,
    kill_switch: killSwitch,
    variants: ['on', 'off'],
    default_variant: 'on',
    rules: [],
    expires_at: null,
    maturity: null,
    release_channel: null,
    availability: null,
    owner_name: null,
    archived_at: null,
    version: 1,
    created_at: '2026-11-01T00:00:00.000Z',
    updated_at: '2026-11-01T00:00:00.000Z',
  };
}

function store(definitions: unknown[] | Error, overrides: unknown[] | Error = []): void {
  db.query.mockImplementation(async (sql: string) => {
    const answer = sql.includes('feature_flag_definitions') ? definitions : overrides;
    if (answer instanceof Error) throw answer;
    return answer;
  });
}

beforeEach(() => {
  resetFlagDefinitionCache();
  db.query.mockReset();
});

describe('readInferenceKillSwitches', () => {
  it('names the model, provider and route an operator closed', async () => {
    store([
      row(modelKillSwitchKey(MODEL_KEY)),
      row(providerKillSwitchKey(ROUTE.provider)),
      row(routeKillSwitchKey(ROUTE_ID)),
    ]);

    const read = await readInferenceKillSwitches(SUBJECT, NOW);

    expect(read.status).toBe('read');
    if (read.status !== 'read') return;
    expect(read.switchedOff.modelKeys).toContain(MODEL_KEY);
    expect(read.switchedOff.providers).toContain(ROUTE.provider);
    expect(read.switchedOff.routeIds).toContain(ROUTE_ID);
  });

  it('keeps a switch closed for one workspace by its override', async () => {
    store(
      [row(modelKillSwitchKey(MODEL_KEY), false)],
      [
        {
          flag_name: modelKillSwitchKey(MODEL_KEY),
          user_id: null,
          organization_id: SUBJECT.workspaceId,
          variant: 'off',
          enabled: false,
          expires_at: null,
        },
      ],
    );

    const read = await readInferenceKillSwitches(SUBJECT, NOW);

    expect(read).toMatchObject({ status: 'read' });
    if (read.status !== 'read') return;
    expect(read.switchedOff.modelKeys).toEqual([MODEL_KEY]);
  });

  it('adds every mandatory restriction, which no flag override can reopen', async () => {
    store([]);
    const read = await readInferenceKillSwitches(SUBJECT, NOW, async () => ({
      status: 'read',
      set: {
        revision: 4,
        subjects: [
          { kind: 'route', id: ROUTE_ID, reason: 'catalog qualification disabled' },
          { kind: 'operator', id: 'baseten', reason: 'incident' },
        ],
      },
    }));
    expect(read).toMatchObject({
      status: 'read',
      switchedOff: { routeIds: [ROUTE_ID], operators: ['baseten'] },
    });
  });

  it('is unverifiable when the mandatory restrictions cannot be read', async () => {
    store([]);
    const read = await readInferenceKillSwitches(SUBJECT, NOW, async () => ({
      status: 'unverifiable',
    }));
    expect(read).toEqual({ status: 'unverifiable' });
  });

  it('is unverifiable on an instance that has never read the store', async () => {
    store(new Error('store unreachable'));

    await expect(readInferenceKillSwitches(SUBJECT, NOW)).resolves.toEqual({
      status: 'unverifiable',
    });
  });

  it('closes every subject a held switch names when the store stops answering', async () => {
    store([row(modelKillSwitchKey(MODEL_KEY), false)]);
    const warm = await readInferenceKillSwitches(SUBJECT, NOW);
    expect(warm).toMatchObject({ status: 'read', switchedOff: { modelKeys: [] } });

    store(new Error('store unreachable'), new Error('store unreachable'));
    const later = await readInferenceKillSwitches(SUBJECT, NOW + 10 * 60_000);

    expect(later.status).toBe('read');
    if (later.status !== 'read') return;
    expect(later.switchedOff.modelKeys).toContain(MODEL_KEY);
  });

  it('closes only what an unreadable row names, and reads every other row', async () => {
    store([
      { ...row('prompt.unrelated', false), rules: 'unreadable' },
      { ...row(routeKillSwitchKey(ROUTE_ID), false), rules: 'unreadable' },
      row(providerKillSwitchKey(ROUTE.provider)),
      row(modelKillSwitchKey(MODEL_KEY), false),
    ]);

    const read = await readInferenceKillSwitches(SUBJECT, NOW);

    expect(read.status).toBe('read');
    if (read.status !== 'read') return;
    expect(read.switchedOff.routeIds).toEqual([ROUTE_ID]);
    expect(read.switchedOff.providers).toEqual([ROUTE.provider]);
    expect(read.switchedOff.modelKeys).toEqual([]);
  });

  it('closes every named subject when only the overrides cannot be read', async () => {
    store([row(providerKillSwitchKey(ROUTE.provider), false)], new Error('overrides unreachable'));

    const read = await readInferenceKillSwitches(SUBJECT, NOW);

    expect(read.status).toBe('read');
    if (read.status !== 'read') return;
    expect(read.switchedOff.providers).toContain(ROUTE.provider);
  });
});

describe('rereadInferenceKillSwitches', () => {
  it('adds a switch closed for everyone after the turn read', async () => {
    store([]);
    const turn = await readInferenceKillSwitches(SUBJECT, NOW);
    if (turn.status !== 'read') throw new Error('the empty store must read');
    expect(rereadInferenceKillSwitches(turn.switchedOff, NOW).modelKeys).toEqual([]);

    store([row(modelKillSwitchKey(MODEL_KEY))]);
    await readInferenceKillSwitches(SUBJECT, NOW + 60_000);

    expect(rereadInferenceKillSwitches(turn.switchedOff, NOW + 60_000).modelKeys).toContain(
      MODEL_KEY,
    );
  });
});
