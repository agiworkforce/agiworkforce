// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  scope: vi.fn(),
  dependents: vi.fn(),
  removeConnectors: vi.fn(),
  audit: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: async () => null }));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: async () => null }));
vi.mock('@/lib/server/rls-db', () => ({ getUserScopedDb: mocks.scope }));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  recordAuditEvent: mocks.audit,
}));
vi.mock('@/lib/connectors/plugin-connectors', () => ({
  removePluginConnectors: mocks.removeConnectors,
}));
vi.mock('@/features/plugins/server/directory/install-gate', () => ({
  refusePluginInstall: async () => null,
}));
vi.mock('@/features/plugins/server/directory/installed-dependents', () => ({
  listMarketplaceDependents: mocks.dependents,
  dependentsRefusalMessage: () => 'Another plugin needs this one.',
}));

import { NextRequest } from 'next/server';
import { DELETE } from '../route';

const ENTRY_ID = '22222222-2222-4222-8222-222222222222';
const statements: Array<{ sql: string; params: unknown[] }> = [];
let owned: Record<string, unknown> | null;

const db = {
  query: async (sql: string, params: unknown[] = []) => {
    statements.push({ sql, params });
    if (sql.includes('installation.id as installation_id')) return owned ? [owned] : [];
    if (sql.includes('delete from public.plugin_marketplace_entries')) return [{ id: ENTRY_ID }];
    return [];
  },
  execute: async (sql: string, params: unknown[] = []) => {
    statements.push({ sql, params });
    return 1;
  },
  transaction: async (work: (tx: unknown) => Promise<unknown>) => work(db),
};

function remove() {
  return DELETE(
    new NextRequest(`http://localhost/api/plugins/authored/${ENTRY_ID}`, { method: 'DELETE' }),
    { params: Promise.resolve({ entryId: ENTRY_ID }) },
  );
}

const ran = (needle: string) => statements.find((statement) => statement.sql.includes(needle));

beforeEach(() => {
  vi.clearAllMocks();
  statements.length = 0;
  owned = {
    source_id: 'source-1',
    plugin_key: 'release-notes',
    name: 'Release notes',
    installation_id: 'installation-1',
  };
  mocks.scope.mockResolvedValue({ db, userId: 'user-1', organizationId: null });
  mocks.dependents.mockResolvedValue([]);
});

describe('DELETE /api/plugins/authored/[entryId]', () => {
  it('removes the owner’s plugin, withdraws it from the directory and drops its connectors', async () => {
    const response = await remove();

    expect(response.status).toBe(204);
    expect(ran('update public.plugin_submissions')?.params).toEqual(['user-1', ENTRY_ID]);
    expect(ran('delete from public.plugin_marketplace_entries')?.params).toEqual([
      ENTRY_ID,
      'user-1',
    ]);
    expect(ran('delete from public.plugin_marketplace_sources')).toBeTruthy();
    expect(mocks.removeConnectors).toHaveBeenCalledWith(expect.anything(), 'release-notes');
    expect(mocks.audit).toHaveBeenCalledTimes(1);
  });

  it('answers not found for a plugin that is not the caller’s, and deletes nothing', async () => {
    owned = null;
    const response = await remove();

    expect(response.status).toBe(404);
    expect(ran('delete from')).toBeUndefined();
    expect(ran('plugin_marketplace_installations installation')?.params).toEqual([
      ENTRY_ID,
      'user-1',
    ]);
  });

  it('refuses while an installed plugin depends on it', async () => {
    mocks.dependents.mockResolvedValue([{ id: 'other', name: 'Other' }]);
    const response = await remove();

    expect(response.status).toBe(409);
    expect(ran('delete from')).toBeUndefined();
  });
});
