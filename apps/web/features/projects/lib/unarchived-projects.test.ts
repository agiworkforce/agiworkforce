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
});
