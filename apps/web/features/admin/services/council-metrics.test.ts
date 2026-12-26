// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));

import { COUNCIL_FAILURE_ENDINGS, readCouncilReport } from './council-metrics';

const WINDOW = {
  from: new Date('2026-12-01T00:00:00.000Z'),
  to: new Date('2026-12-26T00:00:00.000Z'),
};

const failing = (message: string, code: string) =>
  ({
    query: async () => {
      throw Object.assign(new Error(message), { code });
    },
  }) as unknown as DatabaseAdapter;

describe('readCouncilReport', () => {
  it('answers not available where migration 0489 has not been applied', async () => {
    const db = failing('relation "public.councils" does not exist', '42P01');
    expect(await readCouncilReport({ ...WINDOW, db })).toEqual({ available: false });
  });

  it('does not take another failure for a missing Council', async () => {
    await expect(
      readCouncilReport({
        ...WINDOW,
        db: failing('relation "public.staff_roles" does not exist', '42P01'),
      }),
    ).rejects.toThrow('staff_roles');
    await expect(
      readCouncilReport({ ...WINDOW, db: failing('permission denied', '42501') }),
    ).rejects.toThrow('permission denied');
  });

  it('selects no text a person or an agent wrote', async () => {
    const statements: string[] = [];
    const db = {
      query: async (sql: string) => {
        statements.push(sql);
        return [];
      },
    } as unknown as DatabaseAdapter;
    await readCouncilReport({ ...WINDOW, db });

    expect(statements).toHaveLength(5);
    for (const sql of statements) {
      expect(sql).not.toMatch(
        /\b[act]\.(objective|context_text|answer|output|assignment|title|structured|sources|config|plan|hold_message|disagreements|checks|limitations|instructions|responsibility|name)\b/,
      );
      // A note is compared with the known endings and never selected.
      expect(sql.replace(/t\.note like '/g, '')).not.toMatch(/\bnote\b/);
      expect(sql).not.toMatch(/council_messages|council_artifacts|council_presets/);
    }
  });

  it('sorts failures by the sentences the engine still writes', () => {
    const council = path.join(__dirname, '../../../lib/council');
    const engine = ['run-task.ts', 'model-call.ts']
      .map((file) => readFileSync(path.join(council, file), 'utf8'))
      .join('\n');
    for (const [ending] of COUNCIL_FAILURE_ENDINGS) expect(engine).toContain(ending);
  });
});
