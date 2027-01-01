/**
 * @file The plugin pages are the same for every visitor, and a crawler asks for
 * names nobody published. Each answer comes from one cached read, until a write
 * drops it: no visit after the first may wake the database.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StaleWhileRevalidateCache } from '@/test/next-cache-stale-while-revalidate';

const held = vi.hoisted(() => ({
  nextCache: null as StaleWhileRevalidateCache | null,
  query: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('next/cache', async () => {
  const { createStaleWhileRevalidateCache } =
    await import('@/test/next-cache-stale-while-revalidate');
  held.nextCache = createStaleWhileRevalidateCache();
  return held.nextCache;
});
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ query: held.query, execute: held.query }),
  getStripeWebhookDb: vi.fn(),
}));

import { RENDER_CACHE_TAGS } from '@/lib/server/render-cache';
import { expireRenderCache } from '@/lib/server/render-cache-expiry';
import { writePluginSnapshotRecords } from '../directory/snapshot-cache';
import { loadPluginCatalog, loadPluginEntry, loadPluginReleaseHistory } from '../registry-source';

const row = {
  id: 'writing-pack',
  name: 'Writing pack',
  version: '1.0.0',
  description: 'Drafts.',
  category: 'Writing',
  publisher_id: 'agi',
  publisher_name: 'AGI',
  publisher_kind: 'first-party',
  publisher_url: null,
  source: 'builtin',
  status: 'preview',
  web_installable: false,
  manifest: null,
  manifest_url: null,
  sha256: null,
  total_count: 1,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};
const version = {
  plugin_id: 'writing-pack',
  version: '1.0.0',
  status: 'published',
  manifest_url: null,
  sha256: null,
  declared_skills: [],
  permissions: [],
  changelog: '',
  lifecycle_reason: null,
  published_at: '2026-01-01T00:00:00.000Z',
  created_at: '2026-01-01T00:00:00.000Z',
};
const directoryPack = {
  id: 'superpowers',
  slug: 'superpowers',
  name: 'Superpowers',
  declaredSkills: [],
};

let registryRows: unknown[];
let versionStatus: string;
let snapshot: { value: string; stamp: number };

beforeEach(() => {
  held.nextCache?.clear();
  registryRows = [row];
  versionStatus = 'published';
  snapshot = { value: JSON.stringify([directoryPack]), stamp: 1 };
  held.query.mockReset();
  held.query.mockImplementation(async (sql: string, params: unknown[]) => {
    if (sql.includes('insert into public.mcp_response_cache')) {
      snapshot = { value: String(params[3]), stamp: snapshot.stamp + 1 };
      return [{ stamp: snapshot.stamp }];
    }
    if (sql.includes('mcp_response_cache')) {
      return [{ ...snapshot, expires_at_ms: null, scope: 'public' }];
    }
    if (sql.includes('plugin_registry_versions')) return [{ ...version, status: versionStatus }];
    return registryRows;
  });
});

async function visit(id: string): Promise<string> {
  await loadPluginCatalog();
  await loadPluginReleaseHistory(id);
  return (await loadPluginEntry(id)).status;
}

describe('a visit to a plugin page', () => {
  it.each([
    ['a published pack', 'writing-pack', 'ok'],
    ['a pack of the public directory', 'superpowers', 'ok'],
    ['a name nobody published', 'no-such-pack', 'missing'],
  ])('asks the database nothing the second time for %s', async (_what, id, status) => {
    expect(await visit(id)).toBe(status);
    held.query.mockClear();

    expect(await visit(id)).toBe(status);
    expect(held.query).not.toHaveBeenCalled();
  });

  it('asks the database nothing for one unknown name after another', async () => {
    await visit('probe-0');
    held.query.mockClear();
    for (let index = 1; index < 50; index += 1) {
      expect(await visit(`probe-${index}`)).toBe('missing');
    }
    expect(held.query).not.toHaveBeenCalled();
  });

  it('shows a stopped release at once, and then sleeps again', async () => {
    await visit('writing-pack');
    versionStatus = 'suspended';
    expireRenderCache(RENDER_CACHE_TAGS.pluginCatalog);

    expect(await loadPluginReleaseHistory('writing-pack')).toMatchObject([{ status: 'suspended' }]);
    held.query.mockClear();
    await visit('writing-pack');
    expect(held.query).not.toHaveBeenCalled();
  });

  it('loses a pack the refresh removed at once, and then sleeps again', async () => {
    expect(await visit('superpowers')).toBe('ok');
    await writePluginSnapshotRecords([]);

    expect(await visit('superpowers')).toBe('missing');
    held.query.mockClear();
    expect(await visit('superpowers')).toBe('missing');
    expect(held.query).not.toHaveBeenCalled();
  });

  it('never keeps an outage', async () => {
    const answer = held.query.getMockImplementation()!;
    held.query.mockRejectedValue(new Error('database asleep'));
    expect(await visit('writing-pack')).toBe('unavailable');
    held.query.mockImplementation(answer);
    expect(await visit('writing-pack')).toBe('ok');
  });
});
