import { describe, expect, it } from 'vitest';

import { unarchivedProjects } from './unarchived-projects';

const open = { id: 'open', name: 'Open', isArchived: false };
const unmarked = { id: 'unmarked', name: 'Unmarked' };
const away = { id: 'away', name: 'Put away', isArchived: true };

describe('unarchivedProjects', () => {
  it('leaves archived projects out', () => {
    expect(unarchivedProjects([open, away, unmarked])).toEqual([open, unmarked]);
  });

  it('keeps the archived project something is already in', () => {
    expect(unarchivedProjects([open, away], 'away')).toEqual([open, away]);
    expect(unarchivedProjects([open, away], null)).toEqual([open]);
  });

  it('lists the project changed last first, wherever it was added', () => {
    const at = (id: string, updatedAt: string) => ({ id, updatedAt });
    const loaded = [at('b', '2026-12-26T09:00:00.000Z'), at('a', '2026-12-25T09:00:00.000Z')];
    const made = at('new', '2026-12-26T10:00:00.000Z');
    expect(unarchivedProjects([...loaded, made]).map(({ id }) => id)).toEqual(['new', 'b', 'a']);
    expect(loaded.map(({ id }) => id)).toEqual(['b', 'a']);
  });
});
