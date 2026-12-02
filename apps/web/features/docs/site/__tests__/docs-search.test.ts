import { describe, expect, it } from 'vitest';
import { rankDocsSearch, type DocsSearchEntry } from '../docs-search';

const entries: DocsSearchEntry[] = [
  {
    href: '/docs/a',
    title: 'Approvals',
    section: 'Code',
    heading: null,
    text: 'What runs without asking.',
  },
  {
    href: '/docs/b#keys',
    title: 'Gateway',
    section: 'API',
    heading: 'Keys',
    text: 'Approvals pause a run.',
  },
  { href: '/docs/c', title: 'Memory', section: 'Workspace', heading: null, text: 'Short facts.' },
];

describe('rankDocsSearch', () => {
  it('ranks title matches above body matches and needs every word', () => {
    expect(rankDocsSearch(entries, 'approvals').map((hit) => hit.href)).toEqual([
      '/docs/a',
      '/docs/b#keys',
    ]);
    expect(rankDocsSearch(entries, 'approvals memory')).toEqual([]);
  });

  it('returns a snippet around the match and ignores one-letter queries', () => {
    expect(rankDocsSearch(entries, 'pause')[0]?.snippet).toContain('pause');
    expect(rankDocsSearch(entries, 'a')).toEqual([]);
  });
});
