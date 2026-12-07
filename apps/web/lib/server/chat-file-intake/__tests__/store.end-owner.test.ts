import { describe, expect, it } from 'vitest';

import { endIntake, sqlChatFileIntakeStore } from '../store';
import { createQueryDb } from './fake-query-db';

const INTAKE = '11111111-1111-4111-8111-111111111111';
const OWNER = 'chat-file-owner';

const ENDING = { state: 'failed', failureCode: 'scan_unavailable' } as const;

describe('ending an intake', () => {
  it('locks and updates the row only for the user it names', async () => {
    const { db, query } = createQueryDb(async () => []);

    await endIntake(db, {
      intakeId: INTAKE,
      runId: null,
      from: ['uploaded'],
      ending: ENDING,
      nowMs: Date.parse('2026-11-15T09:00:00.000Z'),
      userId: OWNER,
    });

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    const flat = sql.replace(/\s+/g, ' ');
    expect(flat).toMatch(/where id = \$1::uuid and user_id = \$9 for update/);
    expect(flat).toMatch(/and i\.user_id = \$9 returning/);
    expect(flat).not.toMatch(/\$9::text is null/);
    expect(params[8]).toBe(OWNER);
  });

  it('never ends a row for another user through the store bound to one owner', async () => {
    const { db, query } = createQueryDb(async () => []);
    const store = sqlChatFileIntakeStore(db, OWNER);

    await expect(
      store.end({
        intakeId: INTAKE,
        runId: null,
        from: ['uploaded'],
        ending: ENDING,
        nowMs: 1,
        userId: 'someone-else',
      }),
    ).resolves.toBeNull();
    expect(query).not.toHaveBeenCalled();

    await store.end({
      intakeId: INTAKE,
      runId: null,
      from: ['uploaded'],
      ending: ENDING,
      nowMs: 1,
    });
    expect(query.mock.calls[0]?.[1]?.[8]).toBe(OWNER);
  });
});
