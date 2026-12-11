import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: () => ({ query: vi.fn() }) }));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { PLATFORM_ADMIN_ENV_VAR } from '@/features/admin/lib/platform-admin-access';
import {
  CEO_VIEWER,
  STAFF_VIEWER,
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
    const labels = await resolveActorLabels(
      ['user_known', 'user_named', 'user_gone', null],
      db,
      CEO_VIEWER,
    );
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
      CEO_VIEWER,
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
    const recent = await readRecentAuditedChanges(
      'feature_flag_changed',
      ['applied'],
      5,
      db,
      CEO_VIEWER,
    );
    expect(recent[0]?.change.actorLabel).toBe('founder@example.com');
  });

  describe('for anyone but the CEO', () => {
    function staffDb(roles: Array<{ user_id: string; role: string }>) {
      const query = vi.fn(async (sql: string) => {
        if (sql.includes('public.staff_roles')) return roles;
        if (sql.includes('public.profiles')) {
          throw new Error('a staff reader must never cause a profile lookup');
        }
        return [];
      });
      return { db: { query } as unknown as DatabaseAdapter, query };
    }

    it('names the role, or CEO for the platform operator, and never an email, name or id', async () => {
      const previous = process.env[PLATFORM_ADMIN_ENV_VAR];
      process.env[PLATFORM_ADMIN_ENV_VAR] = 'user_ceo';
      try {
        const { db } = staffDb([
          { user_id: 'user_fin', role: 'finance' },
          { user_id: 'user_eng', role: 'engineering' },
        ]);
        const labels = await resolveActorLabels(
          ['user_ceo', 'user_fin', 'user_eng', 'user_former'],
          db,
          STAFF_VIEWER,
        );
        expect(Object.fromEntries(labels)).toEqual({
          user_ceo: 'CEO',
          user_fin: 'Finance',
          user_eng: 'Engineering',
          user_former: 'Staff',
        });
      } finally {
        if (previous === undefined) delete process.env[PLATFORM_ADMIN_ENV_VAR];
        else process.env[PLATFORM_ADMIN_ENV_VAR] = previous;
      }
    });

    it('falls back to Staff, never an email, when the role cannot be read', async () => {
      const db = {
        query: vi.fn().mockRejectedValue(new Error('down')),
      } as unknown as DatabaseAdapter;
      const labels = await resolveActorLabels(['user_known'], db, STAFF_VIEWER);
      expect(labels.get('user_known')).toBe('Staff');
    });

    it('is the default, so a caller that does not say never shows an email', async () => {
      const { db } = staffDb([{ user_id: 'user_known', role: 'support' }]);
      const labels = await resolveActorLabels(['user_known'], db);
      expect(labels.get('user_known')).toBe('Support');
    });

    it('labels the last change of each resource by role', async () => {
      const query = vi.fn(async (sql: string) =>
        sql.includes('public.staff_roles')
          ? [{ user_id: 'user_known', role: 'operations' }]
          : [
              {
                resource_id: 'lever.a',
                user_id: 'user_known',
                created_at: AT,
                details: { status: 'applied', changesBefore: ['on'], changesAfter: ['off'] },
              },
            ],
      );
      const changes = await readLastAuditedChanges(
        'feature_flag_changed',
        ['lever.a'],
        { query } as unknown as DatabaseAdapter,
        STAFF_VIEWER,
      );
      expect(changes.get('lever.a')?.actorLabel).toBe('Operations');
    });
  });
});
