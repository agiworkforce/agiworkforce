import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: () => ({ query: vi.fn() }) }));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  readLastAuditedChanges,
  readRecentAuditedChanges,
  resolveActorLabels,
} from '../audit-last-change';

const AT = '2026-11-30T10:00:00.000Z';

function dbFor(profiles: Array<{ id: string; email: string | null; display_name: string | null }>) {
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('public.profiles')) return profiles;
    return [
      {
        resource_id: 'lever.a',
        user_id: 'user_known',
        created_at: AT,
        details: { status: 'applied', changesBefore: ['on'], changesAfter: ['off'] },
      },
      {
        resource_id: 'lever.b',
        user_id: 'user_gone',
        created_at: AT,
        details: null,
      },
      { resource_id: 'lever.c', user_id: null, created_at: AT, details: null },
    ];
  });
  return { db: { query } as unknown as DatabaseAdapter, query };
}

describe('operator labels on audit lines', () => {
  const profiles = [{ id: 'user_known', email: 'founder@example.com', display_name: 'Founder' }];

  it('resolves an email, then a name, and keeps the id only when the profile is gone', async () => {
    const { db } = dbFor([
      ...profiles,
      { id: 'user_named', email: null, display_name: 'Named Person' },
    ]);
    const labels = await resolveActorLabels(['user_known', 'user_named', 'user_gone', null], db);
    expect(labels.get('user_known')).toBe('founder@example.com');
    expect(labels.get('user_named')).toBe('Named Person');
    expect(labels.get('user_gone')).toBe('user_gone');
  });

  it('labels the last change of each resource', async () => {
    const { db } = dbFor(profiles);
    const changes = await readLastAuditedChanges(
      'feature_flag_changed',
      ['lever.a', 'lever.b'],
      db,
    );
    expect(changes.get('lever.a')).toMatchObject({
      actorId: 'user_known',
      actorLabel: 'founder@example.com',
    });
    expect(changes.get('lever.b')).toMatchObject({ actorId: 'user_gone', actorLabel: 'user_gone' });
    expect(changes.get('lever.c')).toMatchObject({ actorId: null, actorLabel: null });
  });

  it('labels the recently changed resources the same way', async () => {
    const { db } = dbFor(profiles);
    const recent = await readRecentAuditedChanges('feature_flag_changed', ['applied'], 5, db);
    expect(recent[0]?.change.actorLabel).toBe('founder@example.com');
  });
});
