/**
 * @file Crawlers open `/connectors/mcp-directory/<name>`, often for a name that
 * does not exist. Those pages and the icons on them answer from the cached
 * directory, until the refresh job writes a new one.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryKeyValueStore, type KeyValueStore } from '@agiworkforce/key-value';
import type { StaleWhileRevalidateCache } from '@/test/next-cache-stale-while-revalidate';

const held = vi.hoisted(() => ({
  nextCache: null as StaleWhileRevalidateCache | null,
  query: vi.fn(),
  rows: new Map<string, { value: string; stamp: number }>(),
  stamp: 0,
  store: null as KeyValueStore | null,
}));

type KeyValueModule = typeof import('@/lib/server/key-value');
type NavigationModule = typeof import('next/navigation');

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<NavigationModule>()),
  notFound: () => {
    throw new Error('not found');
  },
}));
vi.mock('next/cache', async () => {
  const { createStaleWhileRevalidateCache } =
    await import('@/test/next-cache-stale-while-revalidate');
  held.nextCache = createStaleWhileRevalidateCache();
  return held.nextCache;
});
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: () => held.store,
}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ query: held.query, execute: held.query }),
  getStripeWebhookDb: vi.fn(),
}));
vi.mock('@/app/connectors/mcp-directory/directory-visitor', () => ({
  isDirectoryVisitorSignedIn: async () => false,
}));

import ConnectorDetailPage, { generateMetadata } from '@/app/connectors/mcp-directory/[...id]/page';
import McpDirectoryPage from '@/app/connectors/mcp-directory/page';
import {
  __resetSnapshotMemoryCacheForTests,
  getDirectoryIconUrl,
  getSnapshotRecords,
} from '../memory-cache';
import { DEFAULT_SYNC_STATE, writeSnapshotRecords, writeSyncState } from '../snapshot-cache';
import { directoryRecord } from './fixtures';

const gmail = directoryRecord({
  id: 'gmail',
  name: 'Gmail',
  connectable: 'connect',
  iconUrl: 'https://cdn.example.com/gmail.png',
});

beforeEach(async () => {
  held.nextCache?.clear();
  held.store = createMemoryKeyValueStore();
  held.rows.clear();
  held.query.mockReset();
  held.query.mockImplementation(async (sql: string, params: unknown[]) => {
    const key = `${params[0]}|${params[1]}`;
    if (sql.includes('insert into')) {
      held.stamp += 1;
      held.rows.set(key, { value: String(params[3]), stamp: held.stamp });
      return [{ stamp: held.stamp }];
    }
    const row = held.rows.get(key);
    return row ? [{ ...row, expires_at_ms: null, scope: 'public' }] : [];
  });
  await writeSnapshotRecords([gmail]);
  await writeSyncState({ ...DEFAULT_SYNC_STATE, bootstrapComplete: true });
  held.query.mockClear();
});

/** A visit that reaches a server with nothing in its own memory. */
async function visit(id: string): Promise<'shown' | 'not found'> {
  __resetSnapshotMemoryCacheForTests();
  const params = Promise.resolve({ id: [id] });
  try {
    await generateMetadata({ params });
    await ConnectorDetailPage({ params });
    return 'shown';
  } catch (error) {
    if (error instanceof Error && error.message === 'not found') return 'not found';
    throw error;
  }
}

describe('a visit to a connector page', () => {
  it.each([
    ['a listed connector', 'gmail', 'shown'],
    ['a name that does not exist', 'felt-maps', 'not found'],
  ])('asks the database nothing the second time for %s', async (_what, id, answer) => {
    expect(await visit(id)).toBe(answer);
    await getDirectoryIconUrl('gmail');
    held.query.mockClear();

    expect(await visit(id)).toBe(answer);
    expect(await visit('another-name')).toBe('not found');
    await McpDirectoryPage({ searchParams: Promise.resolve({}) });
    await getDirectoryIconUrl('gmail');
    expect(held.query).not.toHaveBeenCalled();
  });

  it('loses a connector the refresh removed at once, and then sleeps again', async () => {
    expect(await visit('gmail')).toBe('shown');
    await writeSnapshotRecords([]);

    expect(await visit('gmail')).toBe('not found');
    held.query.mockClear();
    expect(await visit('gmail')).toBe('not found');
    expect(held.query).not.toHaveBeenCalled();
  });

  it('leaves whatever dials or installs a connector on the store itself', async () => {
    await getSnapshotRecords();
    held.query.mockClear();
    await getSnapshotRecords();
    expect(held.query).toHaveBeenCalled();
  });
});
