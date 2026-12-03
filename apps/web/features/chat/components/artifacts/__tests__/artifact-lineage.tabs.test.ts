import { describe, expect, it } from 'vitest';

import { lineageTabs } from '../artifact-lineage';

const a = (id: string, title: string | null, createdAt: string, type = 'spreadsheet') => ({
  id,
  type,
  title,
  createdAt,
});

describe('lineageTabs', () => {
  it('collapses updates of one file into a single tab that opens the newest', () => {
    const tabs = lineageTabs([
      a('v1', 'budget.xlsx', '2026-11-26T10:00:00Z'),
      a('v2', 'budget.xlsx', '2026-11-26T10:05:00Z'),
      a('other', 'notes.md', '2026-11-26T10:06:00Z', 'document'),
      a('v3', 'Budget.xlsx', '2026-11-26T10:09:00Z'),
    ]);
    expect(tabs.map((tab) => tab.artifact.id)).toEqual(['v3', 'other']);
    expect([...tabs[0]!.memberIds].sort()).toEqual(['v1', 'v2', 'v3']);
  });

  it('keeps untitled artifacts and different kinds apart', () => {
    const tabs = lineageTabs([
      a('u1', null, '2026-11-26T10:00:00Z'),
      a('u2', null, '2026-11-26T10:01:00Z'),
      a('s', 'report', '2026-11-26T10:02:00Z', 'spreadsheet'),
      a('d', 'report', '2026-11-26T10:03:00Z', 'document'),
    ]);
    expect(tabs.map((tab) => tab.artifact.id)).toEqual(['u1', 'u2', 's', 'd']);
  });
});
