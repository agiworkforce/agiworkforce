import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

// A stand-in for the two handles the app holds. The service handle sees every settings row; the
// administrator's own handle is row-level secured, so another member's row is invisible to it.
// `clear` models the delete's effect: the real one removes the record, a broken one removes nothing.
const store = vi.hoisted(() => ({
  statements: [] as Array<{ sql: string; params: unknown[] }>,
  rows: new Set<string>(),
  deletes: true,
  failOnChunkContaining: null as string | null,
}));
type NeonDbModule = typeof import('@/lib/server/neon-db');
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({
    query: async (sql: string, params: unknown[] = []) => {
      store.statements.push({ sql, params });
      const ids = (Array.isArray(params[0]) ? params[0] : [params[0]]) as string[];
      if (store.failOnChunkContaining !== null && ids.includes(store.failOnChunkContaining)) {
        throw new Error('settings table unavailable');
      }
      if (/^\s*update/i.test(sql)) {
        if (store.deletes) for (const id of ids) store.rows.delete(id);
        return [];
      }
      return ids.filter((id) => store.rows.has(id)).map((id) => ({ user_id: id }));
    },
  }),
}));

import {
  capabilitiesWithoutMemorySwitches,
  withAppliedMemorySwitches,
} from '../workspace-memory-switches';
import {
  clearWorkspaceMemorySwitches,
  clearWorkspaceMemorySwitchesForMembers,
  MEMORY_SWITCH_CLEAR_CHUNK,
} from '../workspace-memory-switch-clears';

const ORG = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  store.statements.length = 0;
  store.rows.clear();
  store.deletes = true;
  store.failOnChunkContaining = null;
});

describe('clearWorkspaceMemorySwitches', () => {
  it('removes one member’s record on the service handle', async () => {
    store.rows.add('user-a');

    await expect(clearWorkspaceMemorySwitches('user-a', ORG)).resolves.toBeUndefined();
    expect(store.rows.has('user-a')).toBe(false);
    const update = store.statements.find((entry) => /^\s*update/i.test(entry.sql));
    expect(update?.params).toEqual(['user-a', ORG]);
  });

  it('throws when the record is still there after the delete', async () => {
    store.rows.add('user-a');
    store.deletes = false;

    await expect(clearWorkspaceMemorySwitches('user-a', ORG)).rejects.toThrow(/still there/);
    expect(store.statements.some((entry) => /^\s*select/i.test(entry.sql))).toBe(true);
  });

  it('reports nothing wrong when there was no record to remove', async () => {
    await expect(clearWorkspaceMemorySwitches('user-without-record', ORG)).resolves.toBeUndefined();
  });
});

describe('clearWorkspaceMemorySwitchesForMembers', () => {
  it('removes the stored switches of every member it is given in one statement', async () => {
    for (const id of ['user-a', 'user-b', 'user-c']) store.rows.add(id);

    await clearWorkspaceMemorySwitchesForMembers(['user-a', 'user-b'], ORG);

    expect([...store.rows]).toEqual(['user-c']);
    const updates = store.statements.filter((entry) => /^\s*update/i.test(entry.sql));
    expect(updates).toHaveLength(1);
    expect(updates[0]?.sql).toMatch(/where user_id = any\(\$1::text\[\]\)/);
    expect(updates[0]?.params).toEqual([['user-a', 'user-b'], ORG]);
  });

  it('reads the rows back on the service handle and throws when a record is still there', async () => {
    store.rows.add('user-a');
    store.deletes = false;

    await expect(clearWorkspaceMemorySwitchesForMembers(['user-a'], ORG)).rejects.toThrow(
      /still there/,
    );
  });

  it('takes no handle, so a caller cannot pass one that cannot see the row', () => {
    expect(clearWorkspaceMemorySwitchesForMembers).toHaveLength(2);
  });

  it('splits a large list into bounded statements and tries every one before it throws', async () => {
    const ids = Array.from(
      { length: MEMORY_SWITCH_CLEAR_CHUNK * 2 + 5 },
      (_, index) => `u-${index}`,
    );
    for (const id of ids) store.rows.add(id);
    store.failOnChunkContaining = 'u-0';

    await expect(clearWorkspaceMemorySwitchesForMembers(ids, ORG)).rejects.toThrow(/unavailable/);

    const updates = store.statements.filter((entry) => /^\s*update/i.test(entry.sql));
    expect(updates).toHaveLength(3);
    expect((updates[0]?.params[0] as string[]).length).toBe(MEMORY_SWITCH_CLEAR_CHUNK);
    expect(store.rows.has('u-0')).toBe(true);
    expect(store.rows.has(ids[ids.length - 1] as string)).toBe(false);
  });

  it('runs nothing for an empty list', async () => {
    await clearWorkspaceMemorySwitchesForMembers([], ORG);

    expect(store.statements).toEqual([]);
  });
});

describe('withAppliedMemorySwitches', () => {
  it('shows a personal account all five switches with the values the server applies', () => {
    const view = withAppliedMemorySwitches({ capabilities: { cloudCodeExecution: true } }, null);

    expect(view['capabilities']).toEqual({
      cloudCodeExecution: true,
      memory: false,
      generateFromHistory: true,
      allowToolAssistedGeneration: false,
      searchPastChats: false,
      includeSensitiveTopics: false,
    });
  });

  it('shows a personal account its own stored values, not a workspace record', () => {
    const view = withAppliedMemorySwitches(
      {
        capabilities: { memory: true, searchPastChats: true },
        workspace_memory: { [ORG]: { memory: false, searchPastChats: false } },
      },
      null,
    );

    expect(view['capabilities']).toMatchObject({ memory: true, searchPastChats: true });
  });

  it('shows a workspace only that member’s record for it', () => {
    const view = withAppliedMemorySwitches(
      {
        capabilities: { memory: true, searchPastChats: true },
        workspace_memory: { [ORG]: { memory: true } },
      },
      ORG,
    );

    expect(view['capabilities']).toMatchObject({ memory: true, searchPastChats: false });
  });
});

describe('capabilitiesWithoutMemorySwitches', () => {
  it('drops the five switches and keeps the rest', () => {
    expect(capabilitiesWithoutMemorySwitches({ memory: true, cloudCodeExecution: false })).toEqual({
      cloudCodeExecution: false,
    });
  });

  it('returns null when only switches were there', () => {
    expect(capabilitiesWithoutMemorySwitches({ memory: true, searchPastChats: false })).toBeNull();
  });
});
